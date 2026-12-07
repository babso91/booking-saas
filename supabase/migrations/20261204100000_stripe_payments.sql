-- Stripe as the payment rail of her SaaS plan (docs/PLATFORM_BILLING_CONTRACT.md,
-- "Stripe"). The billing engine stays the authority: it quotes, prorates and
-- applies; Stripe only takes the money and reports it through the signed
-- webhook, as the existing events (platform_ingest_event). Nothing here
-- grants a right.

-- Her Stripe customer, created at her first payment; her saved card is kept
-- by Stripe (never here), for the renewals.
alter table private.platform_subscriptions add column stripe_customer_id text unique
  check (stripe_customer_id ~ '^cus_[A-Za-z0-9]{1,100}$');

-- What the owner is about to pay: her change still waiting for its payment.
-- Refused under Stripe's 0.50 EUR minimum (a change quoted before the
-- minimum: she cancels it or lets it lapse within the hour, then quotes again).
-- Refused when it is no longer open or lapses within 31 minutes (a Stripe
-- checkout lives 30 minutes at least: it must never outlive the change).
create function public.platform_checkout_target(p_business_id uuid, p_command_id uuid)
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
    'customerId', (select s.stripe_customer_id from private.platform_subscriptions s
                   where s.business_id = p_business_id)
  );
end;
$$;

-- Links her Stripe customer once (the service only): a second customer
-- created by a race is never kept; answers the linked one.
create function public.platform_link_stripe_customer(p_business_id uuid, p_customer_id text)
returns text
language sql
security definer
set search_path = ''
as $$
  update private.platform_subscriptions s set stripe_customer_id = p_customer_id
  where s.business_id = p_business_id and s.stripe_customer_id is null;
  select s.stripe_customer_id from private.platform_subscriptions s where s.business_id = p_business_id;
$$;

-- Her Stripe customer, for the owner only (the page to change her card).
create function public.platform_stripe_customer(p_business_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.platform_owner(p_business_id);
  return (select s.stripe_customer_id from private.platform_subscriptions s
          where s.business_id = p_business_id);
end;
$$;

-- The renewals to charge now (the service only, from the hourly clock): a
-- paying subscription whose period ended, not cancelled at that date, with
-- a Stripe customer. The amount is the one platform_ingest_event accepts:
-- the price of the downgrade scheduled for this renewal, or her own.
create function public.platform_due_renewals()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'businessId', s.business_id,
    'customerId', s.stripe_customer_id,
    'periodEnd', s.current_period_end,
    'amountMinor', private.platform_price_amount(
      coalesce((select c.target_price_version_id from private.platform_change_commands c
                where c.business_id = s.business_id and c.status = 'scheduled'
                  and c.effective_at <= s.current_period_end),
               s.price_version_id), s.business_id)
  ) order by s.current_period_end), '[]'::jsonb)
  from private.platform_subscriptions s
  where s.source = 'billing' and s.state in ('active', 'past_due')
    and s.current_period_end <= pg_catalog.now()
    and (s.cancel_at is null or s.cancel_at > s.current_period_end)
    and s.stripe_customer_id is not null;
$$;

revoke all on function public.platform_checkout_target(uuid, uuid) from public, anon;
grant execute on function public.platform_checkout_target(uuid, uuid) to authenticated;
revoke all on function public.platform_stripe_customer(uuid) from public, anon;
grant execute on function public.platform_stripe_customer(uuid) to authenticated;
revoke all on function public.platform_link_stripe_customer(uuid, text) from public, anon, authenticated;
grant execute on function public.platform_link_stripe_customer(uuid, text) to service_role;
revoke all on function public.platform_due_renewals() from public, anon, authenticated;
grant execute on function public.platform_due_renewals() to service_role;

-- Her renewal charge, reserved by the clock right before it charges (the
-- service only): at most one attempt for a period every 20 hours, even when
-- two runs overlap, and its amount. Her renewal event is checked against
-- that amount: a pro added or a scheduled change moved between the charge
-- and Stripe's event never leaves a paid renewal unapplied.
alter table private.platform_subscriptions
  add column renewal_charged_minor integer check (renewal_charged_minor > 0),
  add column renewal_charged_for timestamptz,
  add column renewal_attempt_at timestamptz;

-- The attempt's time (its idempotency key), or null: an attempt for this
-- period less than 20 hours old, or the period moved.
create function public.platform_reserve_renewal_charge(
  p_business_id uuid, p_period_end timestamptz, p_amount_minor integer)
returns timestamptz
language sql
security definer
set search_path = ''
as $$
  update private.platform_subscriptions s
  set renewal_charged_minor = p_amount_minor, renewal_charged_for = p_period_end,
      renewal_attempt_at = pg_catalog.now()
  where s.business_id = p_business_id and s.current_period_end = p_period_end
    and (s.renewal_charged_for is distinct from p_period_end
         or s.renewal_attempt_at <= pg_catalog.now() - interval '20 hours')
  returning s.renewal_attempt_at;
$$;

revoke all on function public.platform_reserve_renewal_charge(uuid, timestamptz, integer) from public, anon, authenticated;
grant execute on function public.platform_reserve_renewal_charge(uuid, timestamptz, integer) to service_role;

-- The period a renewal event pays, or null when unreadable.
create function private.platform_renewal_of(p_event jsonb)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
begin
  return (p_event ->> 'renewalOf')::timestamptz;
exception when others then
  return null;
end;
$$;
revoke all on function private.platform_renewal_of(jsonb) from public;

-- platform_ingest_event (20261116120000), unchanged but for the renewal:
-- its event names the period it pays (renewalOf), another period grants
-- nothing; and it is checked against the amount reserved above.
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
      select * into v_subscription from private.platform_subscriptions s
      where s.business_id = v_command.business_id;
      insert into private.platform_invoices (
        business_id, event_id, period_start, period_end, status, amount_minor, currency
      ) values (
        v_command.business_id, v_event_id, pg_catalog.now(), v_subscription.current_period_end,
        'issued', v_amount, v_currency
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
    if v_subscription.business_id is null or v_subscription.source <> 'billing'
       or v_subscription.state = 'ended' then
      v_outcome := 'staged';
    elsif v_version <= v_subscription.source_version then
      v_outcome := 'ignored_stale';
    elsif p_event ? 'renewalOf' and private.platform_renewal_of(p_event)
          is distinct from v_subscription.current_period_end then
      -- Another period's payment or failure (a late or second delivery).
      v_outcome := case when v_kind = 'renewal_succeeded' then 'staged' else 'ignored_stale' end;
    elsif v_kind = 'renewal_failed' then
      update private.platform_subscriptions s
      set state = 'past_due', source_version = v_version,
          grace_until = s.current_period_end
            + pg_catalog.make_interval(days => least(greatest(coalesce((p_event ->> 'graceDays')::integer, 7), 0), 30)),
          revision = s.revision + 1
      where s.business_id = v_business;
      v_outcome := 'applied';
    else
      -- The downgrade scheduled for this renewal, if any: the renewal is
      -- paid at its price.
      select * into v_command from private.platform_change_commands c
      where c.business_id = v_business and c.status = 'scheduled'
        and c.effective_at <= v_subscription.current_period_end
      for update;
      -- What the clock charged for this period when it noted it (her team
      -- or scheduled change may have moved since), else the price now.
      v_price := case
        when v_subscription.renewal_charged_for = v_subscription.current_period_end
          then v_subscription.renewal_charged_minor
        else private.platform_price_amount(
          coalesce(v_command.target_price_version_id, v_subscription.price_version_id), v_business)
      end;
      if v_amount is distinct from v_price or v_currency <> 'EUR' then
        v_outcome := 'rejected';
      else
        update private.platform_subscriptions s
        set state = 'active', grace_until = null, source_version = v_version,
            current_period_start = s.current_period_end,
            current_period_end = s.current_period_end + private.platform_period(s.cadence),
            revision = s.revision + 1
        where s.business_id = v_business;
        if v_command.id is not null then
          perform private.platform_apply(v_command, v_event_id);
        end if;
        insert into private.platform_invoices (
          business_id, event_id, period_start, period_end, status, amount_minor, currency
        )
        select v_business, v_event_id, s.current_period_start, s.current_period_end, 'issued',
          v_amount, v_currency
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

-- Stripe refuses a euro payment under 0.50 EUR: a prorated upgrade costs that
-- at least (shown in her quote before she confirms). Same function otherwise.
create or replace function public.platform_quote_change(
  p_business_id uuid,
  p_target_plan text,
  p_target_cadence text,
  p_expected_revision integer,
  p_promo_code text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_subscription private.platform_subscriptions;
  v_target private.platform_price_versions;
  v_target_amount integer;
  v_current_amount integer := 0;
  v_due integer := 0;
  v_mode text;
  v_restarts boolean := false;
  v_effective_at timestamptz;
  v_next_at timestamptz;
  v_period_end timestamptz;
  v_id text := 'q_' || pg_catalog.translate(
    pg_catalog.encode(extensions.gen_random_bytes(12), 'base64'), '+/', '-_');
  v_remaining numeric;
begin
  perform private.platform_owner(p_business_id);
  if nullif(pg_catalog.btrim(p_promo_code), '') is not null then
    raise exception using errcode = 'P0001', message = 'promo_unavailable';
  end if;
  select * into v_target from private.platform_price_versions p
  where p.plan = p_target_plan and p.cadence = p_target_cadence and p.active;
  if v_target.id is null then
    raise exception using errcode = '22023', message = 'invalid_input', hint = 'target';
  end if;
  v_subscription := private.platform_subscription(p_business_id, true);
  v_target_amount := private.platform_price_amount(v_target.id, p_business_id);
  if v_subscription.revision is distinct from p_expected_revision then
    raise exception using errcode = 'P0001', message = 'billing_state_changed';
  end if;
  if exists (
    select 1 from private.platform_change_commands c
    where c.business_id = p_business_id and c.status in ('requested', 'requires_action', 'scheduled')
  ) or (private.platform_effective_plan(p_business_id) = p_target_plan
        and v_subscription.cadence = p_target_cadence
        and v_subscription.source = 'billing' and v_subscription.state <> 'ended') then
    raise exception using errcode = 'P0001', message = 'billing_state_changed';
  end if;

  if v_subscription.price_version_id is not null then
    v_current_amount := private.platform_price_amount(v_subscription.price_version_id, p_business_id);
  end if;

  if v_subscription.source = 'legacy' or v_subscription.state = 'ended'
     or v_target.cadence <> v_subscription.cadence then
    v_mode := 'after_verified_payment';
    v_restarts := true;
    v_due := v_target_amount;
    v_next_at := pg_catalog.now() + private.platform_period(v_target.cadence);
  elsif v_subscription.state <> 'active' or v_subscription.current_period_end <= pg_catalog.now() then
    -- A period not paid or already over: renew first.
    raise exception using errcode = 'P0001', message = 'billing_state_changed';
  elsif v_target_amount > v_current_amount then
    v_mode := 'after_verified_payment';
    v_remaining := extract(epoch from v_subscription.current_period_end - pg_catalog.now())
      / extract(epoch from v_subscription.current_period_end - v_subscription.current_period_start);
    v_due := greatest(50, pg_catalog.round((v_target_amount - v_current_amount) * v_remaining)::integer);
    v_next_at := v_subscription.current_period_end;
    v_period_end := v_subscription.current_period_end;
  else
    v_mode := 'end_of_period';
    v_effective_at := v_subscription.current_period_end;
    v_next_at := v_subscription.current_period_end;
    v_period_end := v_subscription.current_period_end;
  end if;

  insert into private.platform_quotes (
    id, business_id, current_plan, current_cadence, target_price_version_id,
    due_now_minor, next_charge_at, next_charge_minor, recurring_minor, effective_mode,
    effective_at, restarts_period, period_end, subscription_revision, expires_at, created_by
  ) values (
    v_id, p_business_id, private.platform_effective_plan(p_business_id), v_subscription.cadence,
    v_target.id, v_due, v_next_at, v_target_amount, v_target_amount, v_mode,
    v_effective_at, v_restarts, v_period_end, v_subscription.revision,
    pg_catalog.now() + interval '15 minutes', (select auth.uid())
  );

  return pg_catalog.jsonb_build_object(
    'quoteId', v_id,
    'currency', v_target.currency,
    'current', pg_catalog.jsonb_build_object(
      'plan', private.platform_effective_plan(p_business_id), 'cadence', v_subscription.cadence),
    'target', pg_catalog.jsonb_build_object(
      'plan', v_target.plan, 'cadence', v_target.cadence, 'priceVersionId', v_target.id),
    'dueNowMinor', v_due,
    'nextCharge', pg_catalog.jsonb_build_object('at', v_next_at, 'amountMinor', v_target_amount),
    'recurring', pg_catalog.jsonb_build_object('amountMinor', v_target_amount, 'cadence', v_target.cadence),
    'effective', case v_mode
      when 'end_of_period' then pg_catalog.jsonb_build_object('mode', 'end_of_period', 'at', v_effective_at)
      else pg_catalog.jsonb_build_object('mode', 'after_verified_payment') end,
    'expiresAt', pg_catalog.now() + interval '15 minutes',
    'revision', v_subscription.revision,
    'simulated', true
  );
end;
$$;
