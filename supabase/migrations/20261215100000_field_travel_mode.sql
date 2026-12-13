-- Field & Mobile Service Mode (docs/FIELD_TRAVEL_MODE_CONTRACT.md).
--
-- Reserved Gemini migration range: 20261215* - 20261219*.
-- Zero-conflict design:
-- - Additive columns with safe defaults on existing tables (services, appointments).
-- - Dedicated multi-tenant tables (business_travel_settings, business_travel_zones).
-- - Dedicated RPCs with empty search_path and explicit GRANT EXECUTE.
-- - Existing create_public_booking signature remains untouched.

-- ---------------------------------------------------------------------------
-- 1. Travel settings (1:1 with public.businesses)
-- ---------------------------------------------------------------------------

create table if not exists public.business_travel_settings (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  enabled boolean not null default false,
  travel_buffer_minutes integer not null default 0
    check (travel_buffer_minutes between 0 and 180),
  arrival_window_minutes integer not null default 0
    check (arrival_window_minutes in (0, 15, 30, 45, 60)),
  travel_fee_cents integer not null default 0
    check (travel_fee_cents between 0 and 100000),
  require_access_notes boolean not null default false,
  en_route_eta_minutes integer not null default 15
    check (en_route_eta_minutes between 5 and 90),
  updated_at timestamptz not null default pg_catalog.now()
);

alter table public.business_travel_settings enable row level security;

revoke all on table public.business_travel_settings from public, anon, authenticated;
grant select on table public.business_travel_settings to authenticated;

drop policy if exists business_travel_settings_member_select on public.business_travel_settings;
create policy business_travel_settings_member_select
  on public.business_travel_settings
  for select
  to authenticated
  using (public.is_business_member(business_id));

-- ---------------------------------------------------------------------------
-- 2. Geographic tour zones per weekday (0 = Sunday .. 6 = Saturday)
-- ---------------------------------------------------------------------------

create table if not exists public.business_travel_zones (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  label text not null check (pg_catalog.char_length(pg_catalog.btrim(label)) between 1 and 80),
  postal_codes text[] not null default '{}' check (
    pg_catalog.cardinality(postal_codes) between 1 and 50
  ),
  created_at timestamptz not null default pg_catalog.now(),
  unique (business_id, weekday, label)
);

create index if not exists business_travel_zones_business_weekday_idx
  on public.business_travel_zones (business_id, weekday);

alter table public.business_travel_zones enable row level security;

revoke all on table public.business_travel_zones from public, anon, authenticated;
grant select on table public.business_travel_zones to authenticated;

drop policy if exists business_travel_zones_member_select on public.business_travel_zones;
create policy business_travel_zones_member_select
  on public.business_travel_zones
  for select
  to authenticated
  using (public.is_business_member(business_id));

-- ---------------------------------------------------------------------------
-- 3. Additive, backwards-compatible columns on services & appointments
-- ---------------------------------------------------------------------------

alter table public.services
  add column if not exists is_mobile boolean not null default false;

alter table public.appointments
  add column if not exists service_address text
    check (service_address is null or pg_catalog.char_length(service_address) <= 300),
  add column if not exists service_postal_code text
    check (service_postal_code is null or service_postal_code ~ '^[0-9]{5}$'),
  add column if not exists service_city text
    check (service_city is null or pg_catalog.char_length(service_city) <= 120),
  add column if not exists service_lat double precision
    check (service_lat is null or service_lat between -90 and 90),
  add column if not exists service_lng double precision
    check (service_lng is null or service_lng between -180 and 180),
  add column if not exists access_notes text
    check (access_notes is null or pg_catalog.char_length(access_notes) <= 500),
  add column if not exists arrival_window_minutes_snapshot integer not null default 0
    check (arrival_window_minutes_snapshot in (0, 15, 30, 45, 60)),
  add column if not exists travel_fee_cents_snapshot integer not null default 0
    check (travel_fee_cents_snapshot between 0 and 100000),
  add column if not exists en_route_notified_at timestamptz;

-- ---------------------------------------------------------------------------
-- 4. Private helper: postal code matching against a zone's patterns
-- ---------------------------------------------------------------------------

create or replace function private.postal_code_matches_patterns(
  p_postal_code text,
  p_patterns text[]
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select exists (
    select 1
    from pg_catalog.unnest(coalesce(p_patterns, '{}'::text[])) as pat
    where pat ~ '^[0-9]{2,5}$'
      and pg_catalog.left(p_postal_code, pg_catalog.char_length(pat)) = pat
  );
$$;

revoke all on function private.postal_code_matches_patterns(text, text[]) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Public RPC: read non-sensitive travel configuration for a business slug
-- ---------------------------------------------------------------------------

create or replace function public.get_public_travel_config(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_business_id uuid;
  v_settings public.business_travel_settings%rowtype;
  v_zones jsonb;
begin
  -- Same publication visibility filter as get_public_business / get_public_business_hours.
  v_business_id := private.business_id_by_slug(p_slug);

  if v_business_id is null then
    return null;
  end if;

  select *
    into v_settings
  from public.business_travel_settings s
  where s.business_id = v_business_id;

  if not found or not v_settings.enabled then
    return pg_catalog.jsonb_build_object(
      'enabled', false,
      'travel_buffer_minutes', 0,
      'arrival_window_minutes', 0,
      'travel_fee_cents', 0,
      'require_access_notes', false,
      'zones', '[]'::jsonb
    );
  end if;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', z.id,
        'weekday', z.weekday,
        'label', z.label,
        'postal_codes', z.postal_codes
      )
      order by z.weekday asc, z.label asc
    ),
    '[]'::jsonb
  )
    into v_zones
  from public.business_travel_zones z
  where z.business_id = v_business_id;

  return pg_catalog.jsonb_build_object(
    'enabled', v_settings.enabled,
    'travel_buffer_minutes', v_settings.travel_buffer_minutes,
    'arrival_window_minutes', v_settings.arrival_window_minutes,
    'travel_fee_cents', v_settings.travel_fee_cents,
    'require_access_notes', v_settings.require_access_notes,
    'zones', v_zones
  );
end;
$$;

revoke all on function public.get_public_travel_config(text) from public;
grant execute on function public.get_public_travel_config(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Authenticated RPC: atomic replacement of travel settings & tour zones
-- ---------------------------------------------------------------------------

create or replace function public.replace_business_travel_settings(
  p_business_id uuid,
  p_enabled boolean,
  p_travel_buffer_minutes integer,
  p_arrival_window_minutes integer,
  p_travel_fee_cents integer,
  p_require_access_notes boolean,
  p_en_route_eta_minutes integer,
  p_zones jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_zone jsonb;
  v_weekday integer;
  v_label text;
  v_codes text[];
  v_code text;
  v_zones_out jsonb;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_travel_buffer_minutes is null or p_travel_buffer_minutes not between 0 and 180 then
    raise exception 'invalid_travel_buffer' using errcode = '22023';
  end if;

  if p_arrival_window_minutes is null or p_arrival_window_minutes not in (0, 15, 30, 45, 60) then
    raise exception 'invalid_arrival_window' using errcode = '22023';
  end if;

  if p_travel_fee_cents is null or p_travel_fee_cents not between 0 and 100000 then
    raise exception 'invalid_travel_fee' using errcode = '22023';
  end if;

  if p_en_route_eta_minutes is null or p_en_route_eta_minutes not between 5 and 90 then
    raise exception 'invalid_en_route_eta' using errcode = '22023';
  end if;

  if pg_catalog.jsonb_typeof(coalesce(p_zones, '[]'::jsonb)) <> 'array' then
    raise exception 'invalid_travel_zones' using errcode = '22023';
  end if;

  if pg_catalog.jsonb_array_length(coalesce(p_zones, '[]'::jsonb)) > 35 then
    raise exception 'too_many_travel_zones' using errcode = '22023';
  end if;

  -- Serialize with schedule writes for this business.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('business_schedule:' || p_business_id::text, 0)
  );

  insert into public.business_travel_settings (
    business_id,
    enabled,
    travel_buffer_minutes,
    arrival_window_minutes,
    travel_fee_cents,
    require_access_notes,
    en_route_eta_minutes,
    updated_at
  )
  values (
    p_business_id,
    coalesce(p_enabled, false),
    p_travel_buffer_minutes,
    p_arrival_window_minutes,
    p_travel_fee_cents,
    coalesce(p_require_access_notes, false),
    p_en_route_eta_minutes,
    pg_catalog.now()
  )
  on conflict (business_id) do update
    set enabled = excluded.enabled,
        travel_buffer_minutes = excluded.travel_buffer_minutes,
        arrival_window_minutes = excluded.arrival_window_minutes,
        travel_fee_cents = excluded.travel_fee_cents,
        require_access_notes = excluded.require_access_notes,
        en_route_eta_minutes = excluded.en_route_eta_minutes,
        updated_at = excluded.updated_at;

  delete from public.business_travel_zones where business_id = p_business_id;

  for v_zone in
    select value from pg_catalog.jsonb_array_elements(coalesce(p_zones, '[]'::jsonb))
  loop
    v_weekday := (v_zone ->> 'weekday')::integer;
    v_label := pg_catalog.btrim(coalesce(v_zone ->> 'label', ''));

    if v_weekday is null or v_weekday not between 0 and 6 then
      raise exception 'invalid_zone_weekday' using errcode = '22023';
    end if;

    if pg_catalog.char_length(v_label) not between 1 and 80 then
      raise exception 'invalid_zone_label' using errcode = '22023';
    end if;

    select array_agg(distinct pg_catalog.btrim(elem))
      into v_codes
    from pg_catalog.jsonb_array_elements_text(coalesce(v_zone -> 'postal_codes', '[]'::jsonb)) as elem
    where pg_catalog.btrim(elem) <> '';

    if v_codes is null or pg_catalog.cardinality(v_codes) not between 1 and 50 then
      raise exception 'invalid_zone_postal_codes' using errcode = '22023';
    end if;

    foreach v_code in array v_codes loop
      if v_code !~ '^[0-9]{2,5}$' then
        raise exception 'invalid_postal_code_pattern' using errcode = '22023';
      end if;
    end loop;

    insert into public.business_travel_zones (business_id, weekday, label, postal_codes)
    values (p_business_id, v_weekday, v_label, v_codes);
  end loop;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', z.id,
        'weekday', z.weekday,
        'label', z.label,
        'postal_codes', z.postal_codes
      )
      order by z.weekday asc, z.label asc
    ),
    '[]'::jsonb
  )
    into v_zones_out
  from public.business_travel_zones z
  where z.business_id = p_business_id;

  return pg_catalog.jsonb_build_object(
    'enabled', coalesce(p_enabled, false),
    'travel_buffer_minutes', p_travel_buffer_minutes,
    'arrival_window_minutes', p_arrival_window_minutes,
    'travel_fee_cents', p_travel_fee_cents,
    'require_access_notes', coalesce(p_require_access_notes, false),
    'en_route_eta_minutes', p_en_route_eta_minutes,
    'zones', v_zones_out
  );
end;
$$;

revoke all on function public.replace_business_travel_settings(uuid, boolean, integer, integer, integer, boolean, integer, jsonb) from public, anon;
grant execute on function public.replace_business_travel_settings(uuid, boolean, integer, integer, integer, boolean, integer, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Service-role RPC: attach & validate client travel address on an appointment
-- ---------------------------------------------------------------------------

create or replace function public.attach_appointment_travel_details(
  p_appointment_id uuid,
  p_service_address text,
  p_service_postal_code text,
  p_service_city text,
  p_service_lat double precision default null,
  p_service_lng double precision default null,
  p_access_notes text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_appt record;
  v_settings public.business_travel_settings%rowtype;
  v_weekday integer;
  v_has_day_zones boolean;
  v_zone_ok boolean;
begin
  select a.id, a.business_id, a.starts_at, b.timezone
    into v_appt
  from public.appointments a
  join public.businesses b on b.id = a.business_id
  where a.id = p_appointment_id;

  if not found then
    raise exception 'appointment_not_found' using errcode = 'P0002';
  end if;

  if p_service_address is null or pg_catalog.char_length(pg_catalog.btrim(p_service_address)) not between 4 and 300 then
    raise exception 'invalid_service_address' using errcode = '22023';
  end if;

  if p_service_postal_code is null or pg_catalog.btrim(p_service_postal_code) !~ '^[0-9]{5}$' then
    raise exception 'invalid_service_postal_code' using errcode = '22023';
  end if;

  select *
    into v_settings
  from public.business_travel_settings s
  where s.business_id = v_appt.business_id;

  -- Check weekday geographic tour restrictions if any are configured for that local weekday.
  v_weekday := extract(dow from (v_appt.starts_at at time zone v_appt.timezone))::integer;

  select exists (
    select 1
    from public.business_travel_zones z
    where z.business_id = v_appt.business_id
      and z.weekday = v_weekday
  )
    into v_has_day_zones;

  if v_has_day_zones then
    select exists (
      select 1
      from public.business_travel_zones z
      where z.business_id = v_appt.business_id
        and z.weekday = v_weekday
        and private.postal_code_matches_patterns(pg_catalog.btrim(p_service_postal_code), z.postal_codes)
    )
      into v_zone_ok;

    if not v_zone_ok then
      raise exception 'travel_zone_unavailable_for_day' using errcode = 'P0001';
    end if;
  end if;

  update public.appointments
     set service_address = pg_catalog.btrim(p_service_address),
         service_postal_code = pg_catalog.btrim(p_service_postal_code),
         service_city = nullif(pg_catalog.btrim(coalesce(p_service_city, '')), ''),
         service_lat = p_service_lat,
         service_lng = p_service_lng,
         access_notes = nullif(pg_catalog.btrim(coalesce(p_access_notes, '')), ''),
         arrival_window_minutes_snapshot = coalesce(v_settings.arrival_window_minutes, 0),
         travel_fee_cents_snapshot = coalesce(v_settings.travel_fee_cents, 0)
   where id = p_appointment_id;
end;
$$;

revoke all on function public.attach_appointment_travel_details(uuid, text, text, text, double precision, double precision, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 8. Authenticated RPC: record 1-tap "En route" timestamp on an appointment
-- ---------------------------------------------------------------------------

create or replace function public.mark_appointment_en_route(
  p_business_id uuid,
  p_appointment_id uuid
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.now();
  v_updated uuid;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  update public.appointments
     set en_route_notified_at = v_now
   where id = p_appointment_id
     and business_id = p_business_id
     and status = 'confirmed'
  returning id into v_updated;

  if v_updated is null then
    raise exception 'appointment_not_found' using errcode = 'P0002';
  end if;

  return v_now;
end;
$$;

revoke all on function public.mark_appointment_en_route(uuid, uuid) from public, anon;
grant execute on function public.mark_appointment_en_route(uuid, uuid) to authenticated;
