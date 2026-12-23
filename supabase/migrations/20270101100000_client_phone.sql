-- The customer's phone number, two things (boss, 2026-12-23):
-- A. Each business chooses whether it is required online. Off by default.
-- B. A known customer who gives another number while booking online never
--    changes her record (she is not verified): it is proposed to the
--    professional, who adds it or ignores it.

-- A. Required online ------------------------------------------------------------

alter table public.business_settings
  add column require_client_phone boolean not null default false;

-- As approval_guard (20261226100000): on the rows, so every public way in is
-- covered, a replayed booking is not refused, and what the professional
-- creates herself (created_by) is free. Before zz_connect_guard: refused
-- before any payment.
create function private.client_phone_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.created_by is null
    and nullif(pg_catalog.btrim(new.client_phone_snapshot), '') is null
    and exists (select 1 from public.business_settings st
                where st.business_id = new.business_id and st.require_client_phone)
    -- A waitlist offer never asked for a number: its claim cannot give one.
    and not exists (
      select 1 from private.waitlist_offers o
      join private.waitlist_requests r on r.id = o.waitlist_request_id
      where o.business_id = new.business_id and o.state = 'offered'
        and o.starts_at = new.starts_at and r.service_id = new.service_id
        and private.canonical_email(r.email::text) = private.canonical_email(new.client_email_snapshot)
    ) then
    raise exception using errcode = '22023', message = 'phone_required', hint = 'phone';
  end if;
  return new;
end;
$$;
create trigger client_phone_guard before insert on public.appointments
  for each row execute function private.client_phone_guard();

create function private.booking_request_phone_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if nullif(pg_catalog.btrim(new.client_phone), '') is null
    and exists (select 1 from public.business_settings st
                where st.business_id = new.business_id and st.require_client_phone) then
    raise exception using errcode = '22023', message = 'phone_required', hint = 'phone';
  end if;
  return new;
end;
$$;
create trigger booking_request_phone_guard before insert on public.booking_requests
  for each row execute function private.booking_request_phone_guard();

-- Only require_client_phone is added to the public profile (20261204110000).
drop function public.get_public_business(text);
create function public.get_public_business(p_slug text)
returns table (
  slug text,
  name text,
  description text,
  location text,
  logo_path text,
  timezone text,
  cancellation_policy text,
  currency text,
  slot_interval_minutes integer,
  minimum_booking_notice_minutes integer,
  maximum_booking_advance_days integer,
  today date,
  waitlist_enabled boolean,
  client_term text,
  require_client_phone boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    b.slug::text,
    b.name,
    b.description,
    b.location,
    b.logo_path,
    b.timezone,
    b.cancellation_policy,
    st.currency,
    st.slot_interval_minutes,
    st.minimum_booking_notice_minutes,
    st.maximum_booking_advance_days,
    private.local_date_of(pg_catalog.now(), b.timezone),
    st.waitlist_enabled,
    st.client_term,
    st.require_client_phone
  from public.businesses b
  join public.business_settings st on st.business_id = b.id
  where b.id = private.business_id_by_slug(p_slug);
$$;
revoke all on function public.get_public_business(text) from public;
grant execute on function public.get_public_business(text) to anon, authenticated, service_role;

-- B. A number given online ------------------------------------------------------

-- What the professional already decided: since when her record's number is
-- the right one, and the numbers she ignored (normalised).
create table private.client_phone_reviews (
  client_id uuid primary key references public.clients (id) on delete cascade,
  reviewed_at timestamptz,
  dismissed text[] not null default '{}'
);
alter table private.client_phone_reviews enable row level security;
revoke all on private.client_phone_reviews from public, anon, authenticated;

create function private.phone_compare_key(p_phone text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    public.crm_phone_key(p_phone),
    pg_catalog.regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g')
  );
$$;

-- Her number changed on the record: older ones are no longer proposed. Her
-- erasure takes her decisions too.
create function private.client_phone_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.erased_at is not null then
    delete from private.client_phone_reviews r where r.client_id = new.id;
  else
    insert into private.client_phone_reviews (client_id, reviewed_at)
    values (new.id, pg_catalog.now())
    on conflict (client_id) do update set reviewed_at = excluded.reviewed_at;
  end if;
  return new;
end;
$$;
create trigger clients_phone_changed
  after update of phone, erased_at on public.clients
  for each row when (
    new.phone is distinct from old.phone or new.erased_at is distinct from old.erased_at
  )
  execute function private.client_phone_changed();

-- The last number she gave online, when it is not her record's, was given
-- after the record's was set, and was not ignored. For an accepted request
-- the number is on the request (the appointment copied her record).
create function private.client_phone_suggestion(p_business_id uuid, p_client_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with given as (
    select 'appointment' as source, a.id, a.client_phone_snapshot as phone,
      a.created_at as given_at, a.starts_at
    from public.appointments a
    where a.business_id = p_business_id and a.client_id = p_client_id
      and a.created_by is null
      and nullif(pg_catalog.btrim(a.client_phone_snapshot), '') is not null
    union all
    select 'request', q.id, q.client_phone, q.created_at, a.starts_at
    from public.booking_requests q
    join public.appointments a on a.id = q.appointment_id
    where q.business_id = p_business_id and a.client_id = p_client_id
      and nullif(pg_catalog.btrim(q.client_phone), '') is not null
  ), last_given as (
    select * from given order by given_at desc, id limit 1
  )
  select pg_catalog.jsonb_build_object(
    'phone', pg_catalog.btrim(g.phone), 'givenAt', g.given_at, 'source', g.source,
    'sourceId', g.id, 'startsAt', g.starts_at
  )
  from last_given g
  join public.clients c on c.id = p_client_id and c.business_id = p_business_id
  left join private.client_phone_reviews r on r.client_id = c.id
  where c.erased_at is null
    and private.phone_compare_key(g.phone) <> private.phone_compare_key(c.phone)
    and (r.reviewed_at is null or g.given_at > r.reviewed_at)
    and not private.phone_compare_key(g.phone) = any (coalesce(r.dismissed, '{}'));
$$;

-- Not crm_*: those run as the caller, under RLS. These two read a private
-- table, so they run as their owner: member check first, then every row is
-- taken by business and customer.
create function public.client_phone_suggestion(p_business_id uuid, p_client_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.crm_assert_member(p_business_id);
  return private.client_phone_suggestion(p_business_id, p_client_id);
end;
$$;

-- Adds the proposed number to her record, or ignores it for good. The number
-- is read again here, never received. Under her record's version, and for
-- the proposal shown (p_source_id).
create function public.client_phone_resolve(
  p_business_id uuid,
  p_client_id uuid,
  p_source_id uuid,
  p_expected_version integer,
  p_accept boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version integer;
  v_suggestion jsonb;
begin
  perform public.crm_assert_member(p_business_id);
  if p_accept is null then
    raise exception using errcode = '22023', message = 'invalid_input', hint = 'accept';
  end if;
  select c.version into v_version from public.clients c
  where c.id = p_client_id and c.business_id = p_business_id
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'client_not_found', hint = 'clientId';
  end if;
  if v_version is distinct from p_expected_version then
    raise exception using errcode = 'P0001', message = 'stale_client', hint = 'expectedVersion';
  end if;
  v_suggestion := private.client_phone_suggestion(p_business_id, p_client_id);
  if v_suggestion is null or v_suggestion ->> 'sourceId' is distinct from p_source_id::text then
    raise exception using errcode = 'P0001', message = 'phone_suggestion_stale';
  end if;
  if p_accept then
    update public.clients c set phone = v_suggestion ->> 'phone'
    where c.id = p_client_id and c.business_id = p_business_id;
  else
    insert into private.client_phone_reviews as r (client_id, dismissed)
    values (p_client_id, array[private.phone_compare_key(v_suggestion ->> 'phone')])
    on conflict (client_id) do update set dismissed = r.dismissed || excluded.dismissed;
  end if;
end;
$$;

revoke all on function private.client_phone_guard() from public, anon, authenticated;
revoke all on function private.booking_request_phone_guard() from public, anon, authenticated;
revoke all on function private.phone_compare_key(text) from public, anon, authenticated;
revoke all on function private.client_phone_changed() from public, anon, authenticated;
revoke all on function private.client_phone_suggestion(uuid, uuid) from public, anon, authenticated;
revoke all on function public.client_phone_suggestion(uuid, uuid) from public, anon, authenticated;
revoke all on function public.client_phone_resolve(uuid, uuid, uuid, integer, boolean) from public, anon, authenticated;
grant execute on function public.client_phone_suggestion(uuid, uuid) to authenticated;
grant execute on function public.client_phone_resolve(uuid, uuid, uuid, integer, boolean) to authenticated;
