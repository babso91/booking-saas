-- « Bienvenue dans Higani » (src/features/platform-billing/welcome-email.ts):
-- sent once per business, at her first verified payment, the same for every
-- plan. welcomed_at claims it: a later payment, a replayed or concurrent
-- Stripe event never sends it again; a delivery to retry is released and the
-- hourly clock sends it.
alter table private.platform_subscriptions add column welcomed_at timestamptz;

-- Those already paying before this email existed are not welcomed later.
update private.platform_subscriptions set welcomed_at = pg_catalog.now()
where source = 'billing';

-- Claims her welcome (the service only), before sending it: one sender
-- only, even with two deliveries of her payment at once. Null: every
-- business waiting (the clock's retry), 20 at most. Answers her address,
-- null when there is none.
create function public.platform_claim_welcome(p_business_id uuid)
returns table (business_id uuid, email text)
language sql
security definer
set search_path = ''
as $$
  with due as (
    select s.business_id from private.platform_subscriptions s
    where s.source = 'billing' and s.welcomed_at is null
      and (p_business_id is null or s.business_id = p_business_id)
    order by s.business_id
    limit 20
    for update skip locked
  ), claimed as (
    update private.platform_subscriptions s set welcomed_at = pg_catalog.now()
    from due where s.business_id = due.business_id
    returning s.business_id
  )
  select c.business_id,
    (select u.email::text from public.business_members m
     join auth.users u on u.id = m.user_id
     where m.business_id = c.business_id and m.role = 'owner' and u.email is not null
     order by m.created_at, m.user_id limit 1)
  from claimed c;
$$;

-- A delivery that may succeed later: the clock takes it again.
create function public.platform_release_welcome(p_business_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.platform_subscriptions s set welcomed_at = null
  where s.business_id = p_business_id;
$$;

revoke all on function public.platform_claim_welcome(uuid) from public, anon, authenticated;
grant execute on function public.platform_claim_welcome(uuid) to service_role;
revoke all on function public.platform_release_welcome(uuid) from public, anon, authenticated;
grant execute on function public.platform_release_welcome(uuid) to service_role;
