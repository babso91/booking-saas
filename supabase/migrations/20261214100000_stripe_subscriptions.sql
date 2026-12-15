-- Her plan as a Stripe subscription (docs/PLATFORM_BILLING_CONTRACT.md,
-- "Stripe"). The engine stays the authority on rights: it quotes, prorates
-- and applies. Stripe now charges the renewals itself (retries, card
-- authentication) and issues a numbered invoice with its PDF for every
-- payment. Its signed events stay the engine's events (platform_ingest_event).

-- Her Stripe subscription: started by her first payment (or a new cadence),
-- kept in step with her plan by the clock.
alter table private.platform_subscriptions add column stripe_subscription_id text unique
  check (stripe_subscription_id ~ '^sub_[A-Za-z0-9]{1,100}$');
-- The subscriptions a new one replaced (a change of cadence): cancelled in
-- Stripe by the server, then forgotten. Only these, never another of hers.
alter table private.platform_subscriptions
  add column stripe_replaced_subscription_ids text[] not null default '{}';

-- Stripe's PDF of the invoice, when Stripe issued one.
alter table private.platform_invoices add column pdf_url text
  check (pdf_url ~ '^https://[a-z0-9.-]+\.stripe\.com/' and pg_catalog.char_length(pdf_url) <= 500);

-- A Stripe renewal (invoice.paid) is a Stripe payment too.
create or replace function private.platform_invoice_simulated() returns trigger language plpgsql set search_path = '' as $$
begin
  new.simulated := new.event_id !~ '^(checkout\.session\.completed:cs_|payment_intent\.succeeded:pi_|invoice\.paid:in_)';
  return new;
end; $$;

-- A time an event gives, or null when absent or unreadable.
create function private.platform_event_time(p_event jsonb, p_key text)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
begin
  return (p_event ->> p_key)::timestamptz;
exception when others then
  return null;
end;
$$;
revoke all on function private.platform_event_time(jsonb, text) from public;

-- platform_checkout_target (20261204100000), plus restartsPeriod: a payment
-- that starts a period starts her subscription; a prorated upgrade is paid once.
create or replace function public.platform_checkout_target(p_business_id uuid, p_command_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_command private.platform_change_commands;
begin
  perform private.platform_owner(p_business_id);
  select * into v_command from private.platform_change_commands c
  where c.id = p_command_id and c.business_id = p_business_id;
  if v_command.id is null or v_command.status <> 'requested' or v_command.due_now_minor < 50
     or v_command.expires_at <= pg_catalog.now() + interval '31 minutes' then
    raise exception using errcode = 'P0001', message = 'billing_state_changed';
  end if;
  return pg_catalog.jsonb_build_object(
    'commandId', v_command.id,
    'plan', v_command.target_plan,
    'cadence', v_command.target_cadence,
    'amountMinor', v_command.due_now_minor,
    'currency', v_command.currency,
    'expiresAt', v_command.expires_at,
    'restartsPeriod', v_command.restarts_period,
    'customerId', (select s.stripe_customer_id from private.platform_subscriptions s
                   where s.business_id = p_business_id)
  );
end;
$$;

-- platform_ingest_event (20261204100000), plus:
--   payment_succeeded {subscriptionId?, periodStart?, periodEnd?}: a payment
--     that starts a period takes Stripe's period and subscription;
--   renewal_* {subscriptionId?}: from her current subscription only;
--   renewal_succeeded {periodEnd?}: the new period ends where Stripe's does
--     (Stripe keeps the day of the month, an interval drifts). It wins a tie
--     with a failure of the same second. Paid (its event's time) at or after
--     the end of her grace: nothing granted. Paid at the price of the
--     downgrade scheduled for it (which applies) or at her own (the
--     downgrade waits for the next renewal); another amount grants nothing
--     and starts her grace, so a mismatch never leaves her rights running.
--     Nothing for a period she cancelled at its end. A payment (of a change
--     or a renewal) counts if made before its deadline (the change's lapse,
--     the end of her grace) and received within the hour after it, the
--     clock closing only then: the same outcome in either order;
--   both {pdfUrl?}: Stripe's PDF on her invoice.
create or replace function public.platform_ingest_event(p_event jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_id text := p_event ->> 'eventId';
  v_kind text := p_event ->> 'kind';
  v_currency text := coalesce(p_event ->> 'currency', 'EUR');
  v_version integer;
  v_command private.platform_change_commands;
  v_subscription private.platform_subscriptions;
  v_business uuid;
  v_outcome text;
  v_amount integer;
  v_price integer;
  v_scheduled_price integer;
  v_deadline timestamptz;
  v_period_start timestamptz := private.platform_event_time(p_event, 'periodStart');
  v_period_end timestamptz := private.platform_event_time(p_event, 'periodEnd');
begin
  if v_event_id is null or v_kind is null
     or v_kind not in ('payment_succeeded', 'payment_failed', 'renewal_succeeded', 'renewal_failed') then
    raise exception using errcode = '22023', message = 'invalid_input', hint = 'event';
  end if;
  begin
    v_version := coalesce((p_event ->> 'sourceVersion')::integer, 0);
    v_amount := (p_event ->> 'amountMinor')::integer;
  exception when others then
    raise exception using errcode = '22023', message = 'invalid_input', hint = 'event';
  end;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('billing_event:' || v_event_id, 0));
  if exists (select 1 from private.platform_billing_events e where e.event_id = v_event_id) then
    return (select e.outcome from private.platform_billing_events e where e.event_id = v_event_id);
  end if;

  if v_kind in ('payment_succeeded', 'payment_failed') then
    begin
      select * into v_command from private.platform_change_commands c
      where c.id = (p_event ->> 'commandId')::uuid;
    exception when invalid_text_representation then
      v_command := null;
    end;
    if v_command.id is not null then
      -- Lock order: the subscription, then the command (as the owner's
      -- actions).
      select * into v_subscription from private.platform_subscriptions s
      where s.business_id = v_command.business_id for update;
      select * into v_command from private.platform_change_commands c
      where c.id = v_command.id for update;
    end if;
    if v_command.id is null then
      v_outcome := 'staged';
    elsif v_version <= v_command.source_version then
      v_outcome := 'ignored_stale';
    elsif v_command.status not in ('requested', 'requires_action') then
      -- Money for a change no longer open: reconcile, never apply.
      v_outcome := case when v_kind = 'payment_succeeded' then 'staged' else 'ignored_stale' end;
    elsif v_kind = 'payment_succeeded' and v_command.expires_at is not null
          and (pg_catalog.to_timestamp(v_version) >= v_command.expires_at
               or pg_catalog.clock_timestamp() >= v_command.expires_at + interval '1 hour') then
      -- Paid after the change lapsed, or received after the hour the clock
      -- waits before closing it: to reconcile, whichever came first.
      v_outcome := 'staged';
    elsif v_kind = 'payment_failed' then
      update private.platform_change_commands c
      set status = 'failed', source_version = v_version, updated_at = pg_catalog.now()
      where c.id = v_command.id;
      update private.platform_subscriptions s set revision = s.revision + 1
      where s.business_id = v_command.business_id;
      v_outcome := 'applied';
    elsif v_amount is distinct from v_command.due_now_minor or v_currency <> v_command.currency
          or (not v_command.restarts_period
              and v_subscription.current_period_end is distinct from v_command.period_end) then
      -- Not the payment of this quote, or its period moved: nothing granted.
      v_outcome := 'staged';
    else
      update private.platform_change_commands c set source_version = v_version where c.id = v_command.id;
      perform private.platform_apply(v_command, v_event_id);
      if v_command.restarts_period then
        -- Stripe's period and subscription, when it gave a sound one.
        update private.platform_subscriptions s
        set current_period_start = case when v_period_end > v_period_start
                                        then v_period_start else s.current_period_start end,
            current_period_end = case when v_period_end > v_period_start
                                      then v_period_end else s.current_period_end end,
            stripe_replaced_subscription_ids = case
              when p_event ? 'subscriptionId' and s.stripe_subscription_id is not null
                   and s.stripe_subscription_id <> p_event ->> 'subscriptionId'
                then pg_catalog.array_append(s.stripe_replaced_subscription_ids, s.stripe_subscription_id)
              else s.stripe_replaced_subscription_ids end,
            stripe_subscription_id = coalesce(p_event ->> 'subscriptionId', s.stripe_subscription_id)
        where s.business_id = v_command.business_id;
      end if;
      select * into v_subscription from private.platform_subscriptions s
      where s.business_id = v_command.business_id;
      insert into private.platform_invoices (
        business_id, event_id, period_start, period_end, status, amount_minor, currency, pdf_url
      ) values (
        v_command.business_id, v_event_id, pg_catalog.now(), v_subscription.current_period_end,
        'issued', v_amount, v_currency, p_event ->> 'pdfUrl'
      );
      v_outcome := 'applied';
    end if;
  else
    begin
      v_business := (p_event ->> 'businessId')::uuid;
    exception when invalid_text_representation then
      v_business := null;
    end;
    select * into v_subscription from private.platform_subscriptions s
    where s.business_id = v_business for update;
    -- The end of her grace for this period: set by a failure, else 8 days
    -- after its end (Stripe's retries).
    v_deadline := coalesce(v_subscription.grace_until,
                           v_subscription.current_period_end + pg_catalog.make_interval(days => 8));
    if v_subscription.business_id is null or v_subscription.source <> 'billing'
       or v_subscription.state = 'ended' then
      v_outcome := 'staged';
    elsif p_event ? 'subscriptionId'
          and (p_event ->> 'subscriptionId') is distinct from v_subscription.stripe_subscription_id then
      -- Another subscription's invoice: never hers to renew or put in grace.
      v_outcome := case when v_kind = 'renewal_succeeded' then 'staged' else 'ignored_stale' end;
    elsif v_version < v_subscription.source_version
          or (v_kind = 'renewal_failed' and v_version = v_subscription.source_version) then
      v_outcome := 'ignored_stale';
    elsif p_event ? 'renewalOf' and private.platform_renewal_of(p_event)
          is distinct from v_subscription.current_period_end then
      -- Another period's payment or failure (a late or second delivery).
      v_outcome := case when v_kind = 'renewal_succeeded' then 'staged' else 'ignored_stale' end;
    elsif v_subscription.cancel_at is not null
          and v_subscription.cancel_at <= v_subscription.current_period_end then
      -- She cancelled at the end of this period: no renewal to grant or to
      -- fail (to reconcile, as after the clock ends her plan).
      v_outcome := case when v_kind = 'renewal_succeeded' then 'staged' else 'ignored_stale' end;
    elsif v_kind = 'renewal_failed' then
      update private.platform_subscriptions s
      set state = 'past_due', source_version = v_version,
          grace_until = s.current_period_end
            + pg_catalog.make_interval(days => least(greatest(coalesce((p_event ->> 'graceDays')::integer, 7), 0), 30)),
          revision = s.revision + 1
      where s.business_id = v_business;
      v_outcome := 'applied';
    elsif pg_catalog.to_timestamp(v_version) >= v_deadline
          or pg_catalog.clock_timestamp() >= v_deadline + interval '1 hour' then
      -- Paid once her grace was over (in grace or not yet: the same
      -- deadline), or received after the hour the clock waits: to
      -- reconcile, whichever came first.
      v_outcome := 'staged';
    else
      -- The downgrade scheduled for this renewal, if any.
      select * into v_command from private.platform_change_commands c
      where c.business_id = v_business and c.status = 'scheduled'
        and c.effective_at <= v_subscription.current_period_end
      for update;
      v_scheduled_price := case when v_command.id is not null then
        private.platform_price_amount(v_command.target_price_version_id, v_business) end;
      -- Her own price: what the old clock charged for this period when it
      -- noted it, else her price now.
      v_price := case
        when v_subscription.renewal_charged_for = v_subscription.current_period_end
          then v_subscription.renewal_charged_minor
        else private.platform_price_amount(v_subscription.price_version_id, v_business)
      end;
      if v_currency <> 'EUR' or (v_amount is distinct from v_scheduled_price
                                 and v_amount is distinct from v_price) then
        -- Not what this renewal costs: nothing granted, and her grace starts
        -- (once), so her rights never outlive an unpaid period.
        update private.platform_subscriptions s
        set state = 'past_due',
            grace_until = v_deadline,
            revision = s.revision + 1
        where s.business_id = v_business;
        v_outcome := 'rejected';
      else
        update private.platform_subscriptions s
        set state = 'active', grace_until = null, source_version = v_version,
            current_period_start = s.current_period_end,
            current_period_end = case when v_period_end > s.current_period_end then v_period_end
                                      else s.current_period_end + private.platform_period(s.cadence) end,
            revision = s.revision + 1
        where s.business_id = v_business;
        if v_amount is not distinct from v_scheduled_price then
          perform private.platform_apply(v_command, v_event_id);
        end if;
        insert into private.platform_invoices (
          business_id, event_id, period_start, period_end, status, amount_minor, currency, pdf_url
        )
        select v_business, v_event_id, s.current_period_start, s.current_period_end, 'issued',
          v_amount, v_currency, p_event ->> 'pdfUrl'
        from private.platform_subscriptions s where s.business_id = v_business;
        v_outcome := 'applied';
      end if;
    end if;
  end if;

  insert into private.platform_billing_events (event_id, kind, payload, outcome)
  values (v_event_id, v_kind, p_event, v_outcome);
  return v_outcome;
end;
$$;

-- What her Stripe subscriptions must say (the service only: the clock, and
-- the server after her actions or payment), one business or all: her next
-- renewal's plan and amount (the downgrade scheduled for it, or her own),
-- her cadence, whether it stops at the period's end, at which revision; an
-- ended plan: the subscription to cancel; the ones it replaced, to cancel.
create function public.platform_stripe_subscriptions(p_business_id uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'businessId', s.business_id,
    'subscriptionId', s.stripe_subscription_id,
    'ended', s.state = 'ended',
    'plan', coalesce(c.target_plan, s.plan),
    'cadence', s.cadence,
    'amountMinor', case when s.state <> 'ended' then private.platform_price_amount(
      coalesce(c.target_price_version_id, s.price_version_id), s.business_id) end,
    'cancelAtPeriodEnd', s.cancel_at is not null,
    'revision', s.revision,
    'periodEnd', s.current_period_end,
    'replaced', pg_catalog.to_jsonb(s.stripe_replaced_subscription_ids)
  ) order by s.business_id), '[]'::jsonb)
  from private.platform_subscriptions s
  left join private.platform_change_commands c
    on c.business_id = s.business_id and c.status = 'scheduled'
   and c.effective_at <= s.current_period_end
  where (s.stripe_subscription_id is not null or s.stripe_replaced_subscription_ids <> '{}')
    and (p_business_id is null or s.business_id = p_business_id);
$$;

-- A Stripe subscription of hers cancelled, forgotten (the service only):
-- only the one named, never a newer one.
create function public.platform_forget_stripe_subscription(p_business_id uuid, p_subscription_id text)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.platform_subscriptions s
  set stripe_subscription_id = case when s.stripe_subscription_id = p_subscription_id
                                    then null else s.stripe_subscription_id end,
      stripe_replaced_subscription_ids = pg_catalog.array_remove(s.stripe_replaced_subscription_ids, p_subscription_id)
  where s.business_id = p_business_id;
$$;

-- platform_list_invoices (20261116120000), plus Stripe's PDF.
create or replace function public.platform_list_invoices(p_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.platform_owner(p_business_id);
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'invoiceId', i.id, 'periodStart', i.period_start, 'periodEnd', i.period_end,
      'status', i.status, 'amountMinor', i.amount_minor, 'currency', i.currency,
      'simulated', i.simulated, 'pdfUrl', i.pdf_url
    ) order by i.period_start desc, i.id)
    from private.platform_invoices i where i.business_id = p_business_id
  ), '[]'::jsonb);
end;
$$;

-- platform_run_due (20261116120000), but a lapsed change and a grace close
-- an hour after their end: a payment made before it (its event's time),
-- received within the hour, still counts (platform_ingest_event); later,
-- it is reconciled.
create or replace function public.platform_run_due()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lapsed integer;
  v_ended integer;
begin
  with lapsed as (
    update private.platform_change_commands c
    set status = 'failed', updated_at = pg_catalog.now()
    where c.status in ('requested', 'requires_action') and c.expires_at <= pg_catalog.now() - interval '1 hour'
    returning c.id
  )
  select pg_catalog.count(*) into v_lapsed from lapsed;

  with ended as (
    update private.platform_subscriptions s
    set state = 'ended', plan = 'core', price_version_id = null, source = 'legacy',
        cancel_at = null, grace_until = null, revision = s.revision + 1
    where s.state <> 'ended' and (
      (s.cancel_at is not null and s.cancel_at <= pg_catalog.now())
      or (s.state = 'past_due' and s.grace_until <= pg_catalog.now() - interval '1 hour')
    )
    returning s.business_id
  )
  select pg_catalog.count(*) into v_ended from ended;
  perform public.set_site_plan(s.business_id, 'core')
  from private.platform_subscriptions s
  join public.sites si on si.business_id = s.business_id
  where s.state = 'ended' and si.plan <> 'core';

  update private.platform_change_commands c
  set status = 'cancelled', updated_at = pg_catalog.now()
  where c.status = 'scheduled' and exists (
    select 1 from private.platform_subscriptions s
    where s.business_id = c.business_id and s.state = 'ended'
  );

  return pg_catalog.jsonb_build_object('lapsed', v_lapsed, 'ended', v_ended);
end;
$$;

revoke all on function public.platform_stripe_subscriptions(uuid) from public, anon, authenticated;
grant execute on function public.platform_stripe_subscriptions(uuid) to service_role;
revoke all on function public.platform_forget_stripe_subscription(uuid, text) from public, anon, authenticated;
grant execute on function public.platform_forget_stripe_subscription(uuid, text) to service_role;
