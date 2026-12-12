-- « Bienvenue dans Higani » (src/features/platform-billing/welcome-email.ts):
-- sent once per business, at her first verified payment, the same for every
-- plan. welcomed_at records it sent: a later payment or a replayed Stripe
-- event never sends it again. welcome_claimed_at holds the one sender; a
-- delivery to retry, or a claim left by a stopped process, is taken again by
-- the hourly clock.
alter table private.platform_subscriptions
  add column welcomed_at timestamptz,
  add column welcome_claimed_at timestamptz;

-- Those already paying before this email existed are not welcomed later.
update private.platform_subscriptions set welcomed_at = pg_catalog.now()
where source = 'billing';

-- Claims her welcome (the service only), before sending it: one sender
-- at a time, even with two deliveries of her payment at once. A claim left
-- by a stopped process expires after 15 minutes and is taken again (the
-- same idempotency key: the provider drops a second copy). Null: every
-- business waiting (the clock's retry), 20 at most. Answers her address,
-- null when there is none.
create function public.platform_claim_welcome(p_business_id uuid)
returns table (business_id uuid, claimed_at timestamptz, email text)
language sql
security definer
set search_path = ''
as $$
  with due as (
    select s.business_id from private.platform_subscriptions s
    where s.source = 'billing' and s.welcomed_at is null
      and (s.welcome_claimed_at is null
           or s.welcome_claimed_at <= pg_catalog.now() - interval '15 minutes')
      and (p_business_id is null or s.business_id = p_business_id)
    order by s.business_id
    limit 20
    for update skip locked
  ), claimed as (
    update private.platform_subscriptions s set welcome_claimed_at = pg_catalog.now()
    from due where s.business_id = due.business_id
    returning s.business_id, s.welcome_claimed_at
  )
  select c.business_id, c.welcome_claimed_at,
    (select u.email::text from public.business_members m
     join auth.users u on u.id = m.user_id
     where m.business_id = c.business_id and m.role = 'owner' and u.email is not null
     order by m.created_at, m.user_id limit 1)
  from claimed c;
$$;

-- Its outcome, under the claim that sent it (claimed_at): sent (or refused
-- for good: never again), or to retry (the clock takes it at its next run).
-- False: that claim expired and another holds it now; nothing changes.
create function public.platform_settle_welcome(
  p_business_id uuid, p_claimed_at timestamptz, p_sent boolean)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with settled as (
    update private.platform_subscriptions s
    set welcomed_at = case when p_sent then pg_catalog.now() end,
        welcome_claimed_at = null
    where s.business_id = p_business_id and s.welcomed_at is null
      and s.welcome_claimed_at = p_claimed_at
    returning 1
  )
  select exists (select 1 from settled);
$$;

revoke all on function public.platform_claim_welcome(uuid) from public, anon, authenticated;
grant execute on function public.platform_claim_welcome(uuid) to service_role;
revoke all on function public.platform_settle_welcome(uuid, timestamptz, boolean) from public, anon, authenticated;
grant execute on function public.platform_settle_welcome(uuid, timestamptz, boolean) to service_role;
