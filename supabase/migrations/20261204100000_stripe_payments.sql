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
  if v_command.id is null or v_command.status <> 'requested' or v_command.due_now_minor < 1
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
