-- Manual Approval Mode & Client Project Photo Uploads (docs/MANUAL_APPROVAL_PHOTOS_CONTRACT.md).
--
-- Reserved Gemini migration range: 20261215* - 20261219*.
-- Zero-conflict design:
-- - Additive columns with safe defaults on public.services.
-- - Dedicated tables public.booking_requests and public.booking_request_photos.
-- - Private Supabase Storage bucket `booking-request-photos` (2 MB, JPEG/PNG/WebP).
-- - Existing public.appointments constraints and create_public_booking signature untouched.

-- ---------------------------------------------------------------------------
-- 1. Additive columns on public.services
-- ---------------------------------------------------------------------------

alter table public.services
  add column if not exists requires_approval boolean not null default false,
  add column if not exists allow_photo_upload boolean not null default false,
  add column if not exists photo_prompt text
    check (photo_prompt is null or pg_catalog.char_length(photo_prompt) <= 240);

-- ---------------------------------------------------------------------------
-- 2. Private storage bucket for client project photos
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'booking-request-photos',
  'booking-request-photos',
  false,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 3. Dedicated booking_requests & booking_request_photos tables
-- ---------------------------------------------------------------------------

create table if not exists public.booking_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  service_id uuid not null,
  request_id uuid not null,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'declined', 'expired')),
  requested_starts_at timestamptz not null,
  requested_duration_minutes integer not null check (requested_duration_minutes between 5 and 720),
  requested_price_cents integer not null check (requested_price_cents >= 0),
  currency text not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  service_name_snapshot text not null check (pg_catalog.char_length(pg_catalog.btrim(service_name_snapshot)) between 1 and 160),
  client_first_name text not null check (pg_catalog.char_length(pg_catalog.btrim(client_first_name)) between 1 and 120),
  client_last_name text check (client_last_name is null or pg_catalog.char_length(client_last_name) <= 120),
  client_email text not null check (
    client_email = pg_catalog.lower(pg_catalog.btrim(client_email))
    and pg_catalog.char_length(client_email) <= 254
  ),
  client_phone text check (client_phone is null or pg_catalog.char_length(client_phone) <= 30),
  project_brief text check (project_brief is null or pg_catalog.char_length(project_brief) <= 2000),
  -- Pro adjustments recorded upon approval or decline
  approved_starts_at timestamptz,
  approved_duration_minutes integer check (approved_duration_minutes is null or approved_duration_minutes between 5 and 720),
  approved_price_cents integer check (approved_price_cents is null or approved_price_cents >= 0),
  pro_response_note text check (pro_response_note is null or pg_catalog.char_length(pro_response_note) <= 1000),
  decline_reason text check (decline_reason is null or pg_catalog.char_length(decline_reason) <= 500),
  appointment_id uuid references public.appointments (id) on delete set null,
  decided_at timestamptz,
  decided_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  unique (business_id, request_id),
  foreign key (service_id, business_id) references public.services (id, business_id) on delete restrict
);

create index if not exists booking_requests_business_status_idx
  on public.booking_requests (business_id, status, created_at desc);

alter table public.booking_requests enable row level security;

revoke all on table public.booking_requests from public, anon, authenticated;
grant select on table public.booking_requests to authenticated;

drop policy if exists booking_requests_member_select on public.booking_requests;
create policy booking_requests_member_select
  on public.booking_requests
  for select
  to authenticated
  using (public.is_business_member(business_id));

create table if not exists public.booking_request_photos (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  booking_request_id uuid not null references public.booking_requests (id) on delete cascade,
  storage_path text not null unique check (pg_catalog.char_length(storage_path) between 5 and 300),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null check (size_bytes between 1 and 2097152),
  position smallint not null default 0 check (position between 0 and 3),
  expires_at timestamptz not null default (pg_catalog.now() + interval '90 days'),
  created_at timestamptz not null default pg_catalog.now()
);

create index if not exists booking_request_photos_request_idx
  on public.booking_request_photos (booking_request_id, position asc);

create index if not exists booking_request_photos_expires_idx
  on public.booking_request_photos (expires_at);

alter table public.booking_request_photos enable row level security;

revoke all on table public.booking_request_photos from public, anon, authenticated;
grant select on table public.booking_request_photos to authenticated;

drop policy if exists booking_request_photos_member_select on public.booking_request_photos;
create policy booking_request_photos_member_select
  on public.booking_request_photos
  for select
  to authenticated
  using (public.is_business_member(business_id));

-- ---------------------------------------------------------------------------
-- 3b. Pseudonymous abuse log for public booking requests (48 h retention)
-- ---------------------------------------------------------------------------

create table private.booking_request_log (
  id bigint generated always as identity primary key,
  business_id uuid not null,
  network_key text,
  email_key text not null,
  photo_count smallint not null default 0 check (photo_count between 0 and 4),
  created_at timestamptz not null default now()
);

alter table private.booking_request_log enable row level security;
revoke all on table private.booking_request_log from public, anon, authenticated, service_role;

create index booking_request_log_network_idx
  on private.booking_request_log (network_key, created_at)
  where network_key is not null;

create index booking_request_log_email_idx
  on private.booking_request_log (business_id, email_key, created_at);

create index booking_request_log_created_idx
  on private.booking_request_log (created_at);

-- ---------------------------------------------------------------------------
-- 4. Service-role RPC: create_booking_request (idempotent + rate-limited)
-- ---------------------------------------------------------------------------

create or replace function public.create_booking_request(
  p_slug text,
  p_service_id uuid,
  p_requested_starts_at timestamptz,
  p_first_name text,
  p_email text,
  p_request_id uuid,
  p_last_name text default null,
  p_phone text default null,
  p_project_brief text default null,
  p_photos jsonb default '[]'::jsonb,
  p_client_ip inet default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid;
  v_business public.businesses%rowtype;
  v_service public.services%rowtype;
  v_existing public.booking_requests%rowtype;
  v_created_id uuid;
  v_email text;
  v_photo jsonb;
  v_photo_count integer;
  v_daily_photos integer;
  v_pos smallint := 0;
  v_now timestamptz := now();
  v_network text;
  v_network_key text;
  v_email_key text;
begin
  -- Same publication visibility filter as get_public_business / create_public_booking.
  v_business_id := private.business_id_by_slug(p_slug);
  if v_business_id is null then
    raise exception 'business_not_found' using errcode = 'P0002';
  end if;

  select *
    into v_business
  from public.businesses b
  where b.id = v_business_id;

  if not found then
    raise exception 'business_not_found' using errcode = 'P0002';
  end if;

  select *
    into v_existing
  from public.booking_requests r
  where r.business_id = v_business.id
    and r.request_id = p_request_id;

  if found then
    return pg_catalog.jsonb_build_object(
      'id', v_existing.id,
      'status', v_existing.status,
      'business_name', v_business.name,
      'service_name', v_existing.service_name_snapshot,
      'requested_starts_at', v_existing.requested_starts_at,
      'requested_duration_minutes', v_existing.requested_duration_minutes,
      'requested_price_cents', v_existing.requested_price_cents,
      'currency', v_existing.currency,
      'replayed', true
    );
  end if;

  if pg_catalog.jsonb_typeof(coalesce(p_photos, '[]'::jsonb)) <> 'array' then
    raise exception 'invalid_photos_payload' using errcode = '22023';
  end if;

  v_photo_count := pg_catalog.jsonb_array_length(coalesce(p_photos, '[]'::jsonb));
  if v_photo_count > 4 then
    raise exception 'too_many_photos' using errcode = '22023';
  end if;

  v_email := pg_catalog.lower(pg_catalog.btrim(p_email));

  -- Layered abuse limits on new requests (never on replays), mirroring
  -- 20261018090000_public_booking_hardening.sql:
  --   - per network (IPv4 or IPv6 /64): 5/hour, 15/24h globally, 3/24h per business
  --   - per email in this business: 10/24h
  --   - per business photo storage quota: max 40 photos / 24h
  if p_client_ip is not null then
    v_network := case
      when pg_catalog.family(p_client_ip) = 4
        then pg_catalog.host(p_client_ip)
      else pg_catalog.network(pg_catalog.set_masklen(p_client_ip, 64))::text
    end;
    v_network_key := private.abuse_key('network:' || v_network);
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('booking_request_network:' || v_network_key, 0)
    );
  end if;
  v_email_key := private.abuse_key('email:' || v_email);

  if (
    v_network_key is not null
    and (
      (
        select pg_catalog.count(*)
        from private.booking_request_log l
        where l.network_key = v_network_key
          and l.created_at > v_now - interval '1 hour'
      ) >= 5
      or (
        select pg_catalog.count(*)
        from private.booking_request_log l
        where l.network_key = v_network_key
          and l.created_at > v_now - interval '24 hours'
      ) >= 15
      or (
        select pg_catalog.count(*)
        from private.booking_request_log l
        where l.network_key = v_network_key
          and l.business_id = v_business.id
          and l.created_at > v_now - interval '24 hours'
      ) >= 3
    )
  ) or (
    select pg_catalog.count(*)
    from private.booking_request_log l
    where l.business_id = v_business.id
      and l.email_key = v_email_key
      and l.created_at > v_now - interval '24 hours'
  ) >= 10 then
    raise exception using errcode = 'P0001', message = 'rate_limited';
  end if;

  if v_photo_count > 0 then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('booking_request_photos:' || v_business.id::text, 0)
    );
    select pg_catalog.count(*)::integer
      into v_daily_photos
    from public.booking_request_photos p
    where p.business_id = v_business.id
      and p.created_at > v_now - interval '24 hours';

    if v_daily_photos + v_photo_count > 40 then
      raise exception using errcode = 'P0001', message = 'rate_limited';
    end if;
  end if;

  select *
    into v_service
  from public.services s
  where s.id = p_service_id
    and s.business_id = v_business.id
    and s.active = true;

  if not found then
    raise exception 'service_not_found' using errcode = 'P0002';
  end if;

  insert into public.booking_requests (
    business_id,
    service_id,
    request_id,
    status,
    requested_starts_at,
    requested_duration_minutes,
    requested_price_cents,
    currency,
    service_name_snapshot,
    client_first_name,
    client_last_name,
    client_email,
    client_phone,
    project_brief
  )
  values (
    v_business.id,
    v_service.id,
    p_request_id,
    'pending',
    p_requested_starts_at,
    v_service.duration_minutes,
    v_service.price_cents,
    coalesce(v_business.currency, 'EUR'),
    v_service.name,
    pg_catalog.btrim(p_first_name),
    nullif(pg_catalog.btrim(coalesce(p_last_name, '')), ''),
    v_email,
    nullif(pg_catalog.btrim(coalesce(p_phone, '')), ''),
    nullif(pg_catalog.btrim(coalesce(p_project_brief, '')), '')
  )
  returning id into v_created_id;

  for v_photo in
    select value from pg_catalog.jsonb_array_elements(coalesce(p_photos, '[]'::jsonb))
  loop
    insert into public.booking_request_photos (
      business_id,
      booking_request_id,
      storage_path,
      mime_type,
      size_bytes,
      position
    )
    values (
      v_business.id,
      v_created_id,
      v_photo ->> 'storage_path',
      v_photo ->> 'mime_type',
      (v_photo ->> 'size_bytes')::integer,
      v_pos
    );
    v_pos := v_pos + 1;
  end loop;

  insert into private.booking_request_log (
    business_id,
    network_key,
    email_key,
    photo_count,
    created_at
  )
  values (
    v_business.id,
    v_network_key,
    v_email_key,
    v_photo_count::smallint,
    v_now
  );

  -- Bounded retention purge (> 48 h, up to 200 rows per call).
  delete from private.booking_request_log l
  where l.id in (
    select o.id
    from private.booking_request_log o
    where o.created_at < v_now - interval '48 hours'
    order by o.created_at
    limit 200
  );

  return pg_catalog.jsonb_build_object(
    'id', v_created_id,
    'status', 'pending',
    'business_name', v_business.name,
    'service_name', v_service.name,
    'requested_starts_at', p_requested_starts_at,
    'requested_duration_minutes', v_service.duration_minutes,
    'requested_price_cents', v_service.price_cents,
    'currency', coalesce(v_business.currency, 'EUR'),
    'replayed', false
  );
end;
$$;

revoke all on function public.create_booking_request(text, uuid, timestamptz, text, text, uuid, text, text, text, jsonb, inet) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Authenticated RPC: approve_booking_request (atomic appointment creation)
-- ---------------------------------------------------------------------------

create or replace function public.approve_booking_request(
  p_business_id uuid,
  p_booking_request_id uuid,
  p_starts_at timestamptz default null,
  p_duration_minutes integer default null,
  p_price_cents integer default null,
  p_pro_response_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.booking_requests%rowtype;
  v_service public.services%rowtype;
  v_client_id uuid;
  v_starts_at timestamptz;
  v_duration integer;
  v_price integer;
  v_ends_at timestamptz;
  v_buffer integer := 0;
  v_appointment_id uuid;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  -- Serialize with schedule writes for this business.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('business_schedule:' || p_business_id::text, 0)
  );

  select *
    into v_req
  from public.booking_requests r
  where r.id = p_booking_request_id
    and r.business_id = p_business_id
  for update;

  if not found then
    raise exception 'booking_request_not_found' using errcode = 'P0002';
  end if;

  if v_req.status <> 'pending' then
    raise exception 'booking_request_already_decided' using errcode = 'P0001';
  end if;

  select *
    into v_service
  from public.services s
  where s.id = v_req.service_id
    and s.business_id = p_business_id;

  v_starts_at := coalesce(p_starts_at, v_req.requested_starts_at);
  v_duration := coalesce(p_duration_minutes, v_req.requested_duration_minutes);
  v_price := coalesce(p_price_cents, v_req.requested_price_cents);

  if v_duration not between 5 and 720 then
    raise exception 'invalid_duration_minutes' using errcode = '22023';
  end if;

  if v_price < 0 then
    raise exception 'invalid_price_cents' using errcode = '22023';
  end if;

  select coalesce(bs.buffer_minutes, 0)
    into v_buffer
  from public.business_settings bs
  where bs.business_id = p_business_id;

  v_ends_at := v_starts_at + pg_catalog.make_interval(mins => v_duration);

  -- Find or create the client within this business by canonical email.
  select c.id
    into v_client_id
  from public.clients c
  where c.business_id = p_business_id
    and c.email = v_req.client_email
  limit 1;

  if v_client_id is null then
    insert into public.clients (
      business_id,
      first_name,
      last_name,
      email,
      phone
    )
    values (
      p_business_id,
      v_req.client_first_name,
      v_req.client_last_name,
      v_req.client_email,
      v_req.client_phone
    )
    returning id into v_client_id;
  end if;

  -- Insert the real confirmed appointment (GiST appointments_no_overlap still enforces slot safety).
  insert into public.appointments (
    business_id,
    client_id,
    service_id,
    starts_at,
    ends_at,
    duration_minutes_snapshot,
    buffer_minutes_snapshot,
    price_cents_snapshot,
    currency,
    service_name_snapshot,
    status,
    internal_notes,
    created_by
  )
  values (
    p_business_id,
    v_client_id,
    v_req.service_id,
    v_starts_at,
    v_ends_at,
    v_duration,
    coalesce(v_buffer, 0),
    v_price,
    v_req.currency,
    coalesce(v_service.name, v_req.service_name_snapshot),
    'confirmed',
    nullif(
      pg_catalog.concat_ws(
        E'\n\n',
        case when v_req.project_brief is not null then 'Demande client : ' || v_req.project_brief end,
        case when nullif(pg_catalog.btrim(coalesce(p_pro_response_note, '')), '') is not null
          then 'Note validation : ' || pg_catalog.btrim(p_pro_response_note)
        end
      ),
      ''
    ),
    auth.uid()
  )
  returning id into v_appointment_id;

  update public.booking_requests
     set status = 'approved',
         approved_starts_at = v_starts_at,
         approved_duration_minutes = v_duration,
         approved_price_cents = v_price,
         pro_response_note = nullif(pg_catalog.btrim(coalesce(p_pro_response_note, '')), ''),
         appointment_id = v_appointment_id,
         decided_at = pg_catalog.now(),
         decided_by = auth.uid(),
         updated_at = pg_catalog.now()
   where id = v_req.id;

  return pg_catalog.jsonb_build_object(
    'booking_request_id', v_req.id,
    'appointment_id', v_appointment_id,
    'status', 'approved',
    'starts_at', v_starts_at,
    'ends_at', v_ends_at,
    'duration_minutes', v_duration,
    'price_cents', v_price
  );
end;
$$;

revoke all on function public.approve_booking_request(uuid, uuid, timestamptz, integer, integer, text) from public, anon;
grant execute on function public.approve_booking_request(uuid, uuid, timestamptz, integer, integer, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Authenticated RPC: decline_booking_request
-- ---------------------------------------------------------------------------

create or replace function public.decline_booking_request(
  p_business_id uuid,
  p_booking_request_id uuid,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.booking_requests%rowtype;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select *
    into v_req
  from public.booking_requests r
  where r.id = p_booking_request_id
    and r.business_id = p_business_id
  for update;

  if not found then
    raise exception 'booking_request_not_found' using errcode = 'P0002';
  end if;

  if v_req.status <> 'pending' then
    raise exception 'booking_request_already_decided' using errcode = 'P0001';
  end if;

  update public.booking_requests
     set status = 'declined',
         decline_reason = nullif(pg_catalog.btrim(coalesce(p_reason, '')), ''),
         decided_at = pg_catalog.now(),
         decided_by = auth.uid(),
         updated_at = pg_catalog.now()
   where id = v_req.id;

  return pg_catalog.jsonb_build_object(
    'booking_request_id', v_req.id,
    'status', 'declined'
  );
end;
$$;

revoke all on function public.decline_booking_request(uuid, uuid, text) from public, anon;
grant execute on function public.decline_booking_request(uuid, uuid, text) to authenticated;
