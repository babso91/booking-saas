-- « Bienvenue dans Higani » (src/features/platform-billing/welcome-email.ts):
-- sent once per business, at her first verified payment, the same for every
-- plan. welcomed_at records it: a later payment or a replayed Stripe event
-- never sends it again.
alter table private.platform_subscriptions add column welcomed_at timestamptz;

-- Those already paying before this email existed are not welcomed later.
update private.platform_subscriptions set welcomed_at = pg_catalog.now()
where source = 'billing';

-- Her address when she paid and was not welcomed yet, else null (the
-- service only, from the Stripe webhook).
create function public.platform_welcome_due(p_business_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select u.email::text
  from private.platform_subscriptions s
  join public.business_members m on m.business_id = s.business_id and m.role = 'owner'
  join auth.users u on u.id = m.user_id
  where s.business_id = p_business_id and s.source = 'billing' and s.welcomed_at is null
    and u.email is not null
  order by m.created_at, m.user_id
  limit 1;
$$;

create function public.platform_mark_welcomed(p_business_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.platform_subscriptions set welcomed_at = pg_catalog.now()
  where business_id = p_business_id and welcomed_at is null;
$$;

revoke all on function public.platform_welcome_due(uuid) from public, anon, authenticated;
grant execute on function public.platform_welcome_due(uuid) to service_role;
revoke all on function public.platform_mark_welcomed(uuid) from public, anon, authenticated;
grant execute on function public.platform_mark_welcomed(uuid) to service_role;
