-- Private revocable iCal (RFC 5545) feed for Apple Calendar & Outlook
-- (docs/ICAL_FEED_CONTRACT.md).
--
-- Reserved Gemini migration range: 20261215* - 20261219*.
-- 100% additive; zero modification to existing tables or Google Calendar sync.

create table if not exists public.business_ical_feeds (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  -- SHA-256 hex digest of the bearer token; raw token is never persisted.
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  enabled boolean not null default true,
  rotated_at timestamptz not null default pg_catalog.now(),
  rotated_by uuid references auth.users (id) on delete set null,
  last_fetched_at timestamptz
);

alter table public.business_ical_feeds enable row level security;

revoke all on table public.business_ical_feeds from public, anon, authenticated;
grant select on table public.business_ical_feeds to authenticated;

drop policy if exists business_ical_feeds_member_select on public.business_ical_feeds;
create policy business_ical_feeds_member_select
  on public.business_ical_feeds
  for select
  to authenticated
  using (public.is_business_member(business_id));

-- ---------------------------------------------------------------------------
-- Authenticated RPC: rotate (create or replace) the feed token hash
-- ---------------------------------------------------------------------------

create or replace function public.rotate_business_ical_feed(
  p_business_id uuid,
  p_token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.now();
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_token_hash' using errcode = '22023';
  end if;

  insert into public.business_ical_feeds (
    business_id,
    token_hash,
    enabled,
    rotated_at,
    rotated_by
  )
  values (
    p_business_id,
    p_token_hash,
    true,
    v_now,
    auth.uid()
  )
  on conflict (business_id) do update
    set token_hash = excluded.token_hash,
        enabled = true,
        rotated_at = excluded.rotated_at,
        rotated_by = excluded.rotated_by;

  return pg_catalog.jsonb_build_object(
    'enabled', true,
    'rotatedAt', v_now
  );
end;
$$;

revoke all on function public.rotate_business_ical_feed(uuid, text) from public, anon;
grant execute on function public.rotate_business_ical_feed(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Authenticated RPC: revoke/disable the feed immediately
-- ---------------------------------------------------------------------------

create or replace function public.revoke_business_ical_feed(
  p_business_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  delete from public.business_ical_feeds
  where business_id = p_business_id;

  return pg_catalog.jsonb_build_object('enabled', false);
end;
$$;

revoke all on function public.revoke_business_ical_feed(uuid) from public, anon;
grant execute on function public.revoke_business_ical_feed(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Service-role RPC: read confirmed appointments for an active feed token hash
-- (J-30 to J+180 window, zero private internal notes or client PII).
-- ---------------------------------------------------------------------------

create or replace function public.get_ical_feed_appointments(
  p_token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_feed public.business_ical_feeds%rowtype;
  v_business public.businesses%rowtype;
  v_events jsonb;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return null;
  end if;

  select *
    into v_feed
  from public.business_ical_feeds f
  where f.token_hash = p_token_hash
    and f.enabled = true;

  if not found then
    return null;
  end if;

  select *
    into v_business
  from public.businesses b
  where b.id = v_feed.business_id;

  if not found then
    return null;
  end if;

  update public.business_ical_feeds
     set last_fetched_at = pg_catalog.now()
   where business_id = v_feed.business_id;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', a.id,
        'version', a.version,
        'startsAt', a.starts_at,
        'endsAt', a.ends_at,
        'updatedAt', a.updated_at,
        'serviceName', a.service_name_snapshot,
        'clientName', pg_catalog.btrim(pg_catalog.concat_ws(' ', c.first_name, c.last_name))
      )
      order by a.starts_at asc
    ),
    '[]'::jsonb
  )
    into v_events
  from public.appointments a
  join public.clients c
    on c.id = a.client_id
   and c.business_id = a.business_id
  where a.business_id = v_feed.business_id
    and a.status = 'confirmed'
    and a.starts_at >= (pg_catalog.now() - interval '30 days')
    and a.starts_at <= (pg_catalog.now() + interval '180 days');

  return pg_catalog.jsonb_build_object(
    'businessName', v_business.name,
    'timezone', v_business.timezone,
    'events', v_events
  );
end;
$$;

revoke all on function public.get_ical_feed_appointments(text) from public, anon, authenticated;
