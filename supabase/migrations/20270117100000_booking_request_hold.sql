-- Booking requests that hold their slot (docs/MANUAL_APPROVAL_PHOTOS_CONTRACT.md).
-- A request is computed by the booking path itself, holds its slot for 24 h
-- (never past its start), then is accepted, declined, or lapses by itself.

alter table public.booking_requests
  add column expires_at timestamptz,
  add column held tstzrange,
  add column buffer_minutes integer not null default 0,
  add column options_snapshot jsonb not null default '[]'::jsonb,
  -- Home visit: the address, and the travel fee announced with the request.
  -- Only while it waits.
  add column travel jsonb;

-- No screen ever took a request: nothing held, nobody to tell.
update public.booking_requests set status = 'expired', updated_at = now() where status = 'pending';

alter table public.booking_requests add constraint booking_requests_pending_holds
  check (status <> 'pending' or (held is not null and expires_at is not null));
create index booking_requests_pending_idx on public.booking_requests (business_id, expires_at)
  where status = 'pending';

create function private.booking_request_forget_travel()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.travel := null;
  return new;
end;
$$;
revoke all on function private.booking_request_forget_travel() from public, anon, authenticated;
create trigger booking_request_forget_travel before update on public.booking_requests
  for each row when (new.status <> 'pending' and new.travel is not null)
  execute function private.booking_request_forget_travel();

-- ---------------------------------------------------------------------------
-- E-mails: one per request and kind, claimed then settled by the server.
-- ---------------------------------------------------------------------------
create table private.booking_request_notices (
  request_id uuid not null references public.booking_requests (id) on delete cascade,
  kind text not null check (kind in ('to_answer', 'received', 'declined', 'expired')),
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  settled_at timestamptz,
  primary key (request_id, kind)
);
create index booking_request_notices_due_idx on private.booking_request_notices (created_at)
  where settled_at is null;
alter table private.booking_request_notices enable row level security;
revoke all on table private.booking_request_notices from public, anon, authenticated, service_role;

create function public.booking_request_claim_notices(p_request_id uuid default null)
returns table (
  request_id uuid, kind text, claimed_at timestamptz, business_id uuid, email text,
  business_name text, slug text, timezone text, service_name text, starts_at timestamptz,
  expires_at timestamptz, duration_minutes integer, price_cents integer, currency text, travel_fee_cents integer,
  first_name text, last_name text, project_brief text, decline_reason text
)
language sql security definer set search_path = '' as $$
  with due as (
    select n.request_id, n.kind
    from private.booking_request_notices n
    join public.booking_requests r on r.id = n.request_id
    where n.settled_at is null
      and (n.claimed_at is null or n.claimed_at <= now() - interval '15 minutes')
      -- Too old to be of use, answered meanwhile, or erased.
      and n.created_at > now() - interval '24 hours'
      and (n.kind in ('declined', 'expired') or (r.status = 'pending' and r.expires_at > now()))
      and r.client_email like '%@%'
      and (p_request_id is null or n.request_id = p_request_id)
    order by n.created_at
    limit 20
    for update of n skip locked
  ), claimed as (
    update private.booking_request_notices n set claimed_at = now()
    from due where n.request_id = due.request_id and n.kind = due.kind
    returning n.request_id, n.kind, n.claimed_at
  )
  select c.request_id, c.kind, c.claimed_at, r.business_id,
    case when c.kind = 'to_answer' then (
      select u.email::text from public.business_members m
      join auth.users u on u.id = m.user_id
      where m.business_id = r.business_id and m.role = 'owner' and u.email is not null
      order by m.created_at, m.user_id limit 1
    ) else r.client_email end,
    b.name, b.slug::text, b.timezone, r.service_name_snapshot, r.requested_starts_at,
    r.expires_at, r.requested_duration_minutes, r.requested_price_cents, r.currency,
    (r.travel ->> 'feeCents')::integer,
    r.client_first_name, r.client_last_name, r.project_brief, r.decline_reason
  from claimed c
  join public.booking_requests r on r.id = c.request_id
  join public.businesses b on b.id = r.business_id;
$$;

create function public.booking_request_settle_notice(
  p_request_id uuid, p_kind text, p_claimed_at timestamptz, p_done boolean
)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update private.booking_request_notices n
  set settled_at = case when p_done then now() end,
      claimed_at = case when p_done then n.claimed_at end
  where n.request_id = p_request_id and n.kind = p_kind and n.claimed_at = p_claimed_at
    and n.settled_at is null;
  return found;
end;
$$;

-- Requests nobody answered. Their slot is already free: every reader looks at
-- expires_at, this only writes it down and tells the customer.
create function public.booking_request_expire()
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  with lapsed as (
    update public.booking_requests r set status = 'expired', updated_at = now()
    where r.id in (
      select id from public.booking_requests
      where status = 'pending' and expires_at <= now()
      order by expires_at limit 200 for update skip locked
    )
    returning r.id
  )
  insert into private.booking_request_notices (request_id, kind) select id, 'expired' from lapsed;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ---------------------------------------------------------------------------
-- The hold: in the busy ranges every slot list reads, and refused at the write.
-- ---------------------------------------------------------------------------
alter function private.external_busy(uuid, timestamptz, timestamptz) rename to external_busy_before_requests;
create function private.external_busy(p_business_id uuid, p_from timestamptz, p_to timestamptz)
returns tstzmultirange language sql stable set search_path = '' as $$
  select private.external_busy_before_requests(p_business_id, p_from, p_to)
    + coalesce(range_agg(r.held), '{}'::tstzmultirange)
  from public.booking_requests r
  where r.business_id = p_business_id and r.status = 'pending' and r.expires_at > now()
    and r.held && tstzrange(p_from, p_to, '[)')
$$;
revoke all on function private.external_busy(uuid, timestamptz, timestamptz) from public, anon, authenticated;

create function private.booking_request_hold_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'cancelled'
    or (tg_op = 'UPDATE' and old.status <> 'cancelled' and old.occupied_window = new.occupied_window) then
    return new;
  end if;
  if exists (
    select 1 from public.booking_requests r
    where r.business_id = new.business_id and r.status = 'pending'
      and r.expires_at > clock_timestamp() and r.held && new.occupied_window
  ) then
    -- The professional is told what holds it; a customer only that it is taken.
    raise exception using errcode = 'P0001',
      message = case when auth.uid() is null then 'slot_unavailable' else 'booking_request_held' end;
  end if;
  return new;
end;
$$;
revoke all on function private.booking_request_hold_guard() from public, anon, authenticated;
create trigger booking_request_hold_guard before insert or update on public.appointments
  for each row execute function private.booking_request_hold_guard();

-- ---------------------------------------------------------------------------
-- Asking: the booking path computes everything, up to its refusal.
-- ---------------------------------------------------------------------------
create or replace function private.approval_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.created_by is null and exists (
    select 1 from public.services s
    where s.id = new.service_id and s.business_id = new.business_id and s.requires_approval
  ) then
    raise exception using errcode = 'P0001', message = 'approval_required', hint = 'serviceId',
      detail = jsonb_build_object(
        'price', new.price_cents_snapshot, 'duration', new.duration_minutes_snapshot,
        'buffer', new.buffer_minutes_snapshot, 'currency', new.currency,
        'service', new.service_name_snapshot, 'options', new.options_snapshot,
        'held', new.occupied_window)::text;
  end if;
  return new;
end;
$$;

-- Replaced by the payload form below.
drop function public.create_booking_request(
  text, uuid, timestamptz, text, text, uuid, text, text, text, jsonb, inet);

-- p_booking: the body of a public booking (slug, serviceId, startsAt, firstName,
-- lastName, email, phone, requestId, optionChoiceIds, expected..., travel).
create function public.create_booking_request(
  p_booking jsonb, p_brief text, p_photos jsonb, p_client_ip inet
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_business uuid := private.business_id_by_slug(p_booking ->> 'slug');
  v_request_id uuid := (p_booking ->> 'requestId')::uuid;
  v_starts_at timestamptz := (p_booking ->> 'startsAt')::timestamptz;
  v_email text := private.canonical_email(p_booking ->> 'email');
  v_photos jsonb := coalesce(p_photos, '[]'::jsonb);
  v_photo_count integer;
  v_network_key text;
  v_email_key text;
  v_detail text;
  v_terms jsonb;
  v_row public.booking_requests;
  v_replayed boolean := true;
begin
  if v_business is null then
    raise exception using errcode = 'P0002', message = 'business_not_found';
  end if;
  if v_request_id is null or p_client_ip is null then
    raise exception using errcode = '22023', message = 'invalid_input';
  end if;
  if jsonb_typeof(v_photos) <> 'array' or jsonb_array_length(v_photos) > 4 then
    raise exception using errcode = '22023', message = 'invalid_input', hint = 'photos';
  end if;
  v_photo_count := jsonb_array_length(v_photos);
  perform private.lock_business_schedule(v_business);

  select * into v_row from public.booking_requests r
  where r.business_id = v_business and r.request_id = v_request_id;
  if not found then
    v_replayed := false;
    v_network_key := private.abuse_key('network:' || case
      when family(p_client_ip) = 4 then host(p_client_ip)
      else network(set_masklen(p_client_ip, 64))::text end);
    v_email_key := private.abuse_key('email:' || v_email);
    perform pg_advisory_xact_lock(hashtextextended('booking_request_network:' || v_network_key, 0));
    -- A request keeps a slot from everybody else for a day: 2 at once per
    -- address here, and the limits of a booking per network.
    if (select count(*) from private.booking_request_log l
        where l.network_key = v_network_key and l.created_at > now() - interval '1 hour') >= 5
      or (select count(*) from private.booking_request_log l
          where l.network_key = v_network_key and l.created_at > now() - interval '24 hours') >= 15
      or (select count(*) from private.booking_request_log l
          where l.network_key = v_network_key and l.business_id = v_business
            and l.created_at > now() - interval '24 hours') >= 3
      or (select count(*) from private.booking_request_log l
          where l.business_id = v_business and l.email_key = v_email_key
            and l.created_at > now() - interval '24 hours') >= 10
      or (select count(*) from public.booking_requests r
          where r.business_id = v_business and r.client_email = v_email
            and r.status = 'pending' and r.expires_at > now()) >= 2
      or v_photo_count > 0 and v_photo_count + (
          select count(*) from public.booking_request_photos p
          where p.business_id = v_business and p.created_at > now() - interval '24 hours') > 40 then
      raise exception using errcode = 'P0001', message = 'rate_limited';
    end if;

    -- Same rules, same price, same slot as a booking: only the last step,
    -- the appointment, is refused, and all of it undone.
    begin
      -- shortcut: no offer on a request, it would have to hold its quota for a day.
      perform private.connect_book(p_booking - 'quoteRef', p_client_ip);
      raise exception using errcode = 'P0001', message = 'approval_not_required', hint = 'serviceId';
    exception when raise_exception then
      if sqlerrm <> 'approval_required' then raise; end if;
      get stacked diagnostics v_detail = pg_exception_detail;
      v_terms := v_detail::jsonb;
    end;

    insert into public.booking_requests (
      business_id, service_id, request_id, requested_starts_at, requested_duration_minutes,
      requested_price_cents, currency, service_name_snapshot, client_first_name, client_last_name,
      client_email, client_phone, project_brief, expires_at, held, buffer_minutes, options_snapshot, travel
    ) values (
      v_business, (p_booking ->> 'serviceId')::uuid, v_request_id, v_starts_at,
      (v_terms ->> 'duration')::integer, (v_terms ->> 'price')::integer, v_terms ->> 'currency',
      v_terms ->> 'service', btrim(p_booking ->> 'firstName'),
      nullif(btrim(p_booking ->> 'lastName'), ''), v_email, nullif(btrim(p_booking ->> 'phone'), ''),
      nullif(btrim(p_brief), ''), least(now() + interval '24 hours', v_starts_at),
      (v_terms ->> 'held')::tstzrange, (v_terms ->> 'buffer')::integer, v_terms -> 'options',
      -- The server's fee, over anything the body would say.
      (select p_booking -> 'travel' || jsonb_build_object(
         'feeCents', t.travel_fee_cents, 'arrivalWindowMinutes', t.arrival_window_minutes)
       from public.services s
       join public.business_travel_settings t on t.business_id = s.business_id and t.enabled
       where s.id = (p_booking ->> 'serviceId')::uuid and s.is_mobile)
    ) returning * into v_row;

    insert into public.booking_request_photos
      (business_id, booking_request_id, storage_path, mime_type, size_bytes, position)
    select v_business, v_row.id, p.value ->> 'storage_path', p.value ->> 'mime_type',
      (p.value ->> 'size_bytes')::integer, (p.ordinality - 1)::smallint
    from jsonb_array_elements(v_photos) with ordinality p;

    insert into private.booking_request_notices (request_id, kind)
    values (v_row.id, 'to_answer'), (v_row.id, 'received');
    insert into private.booking_request_log (business_id, network_key, email_key, photo_count)
    values (v_business, v_network_key, v_email_key, v_photo_count);
    delete from private.booking_request_log l where l.id in (
      select o.id from private.booking_request_log o
      where o.created_at < now() - interval '48 hours' order by o.created_at limit 200);
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'status', case when v_row.status = 'pending' and v_row.expires_at <= now() then 'expired' else v_row.status end,
    'business_name', (select b.name from public.businesses b where b.id = v_business),
    'service_name', v_row.service_name_snapshot,
    'requested_starts_at', v_row.requested_starts_at,
    'requested_duration_minutes', v_row.requested_duration_minutes,
    'requested_price_cents', v_row.requested_price_cents,
    'currency', v_row.currency, 'expires_at', v_row.expires_at, 'replayed', v_replayed);
end;
$$;

-- ---------------------------------------------------------------------------
-- Answering.
-- ---------------------------------------------------------------------------
create function private.booking_request_to_answer(p_business_id uuid, p_id uuid)
returns public.booking_requests language plpgsql set search_path = '' as $$
declare v_row public.booking_requests;
begin
  if not public.is_business_member(p_business_id) then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  perform private.lock_business_schedule(p_business_id);
  select * into v_row from public.booking_requests r
  where r.id = p_id and r.business_id = p_business_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'booking_request_not_found';
  end if;
  if v_row.status = 'expired' or (v_row.status = 'pending' and v_row.expires_at <= clock_timestamp()) then
    raise exception using errcode = 'P0001', message = 'booking_request_expired';
  end if;
  if v_row.status <> 'pending' then
    raise exception using errcode = 'P0001', message = 'booking_request_already_decided';
  end if;
  return v_row;
end;
$$;

create or replace function public.approve_booking_request(
  p_business_id uuid, p_booking_request_id uuid, p_starts_at timestamptz default null,
  p_duration_minutes integer default null, p_price_cents integer default null,
  p_pro_response_note text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_req public.booking_requests := private.booking_request_to_answer(p_business_id, p_booking_request_id);
  v_duration integer := coalesce(p_duration_minutes, v_req.requested_duration_minutes);
  v_price integer := coalesce(p_price_cents, v_req.requested_price_cents);
  v_ends_at timestamptz := v_req.requested_starts_at + make_interval(mins => v_duration);
  v_note text := nullif(btrim(p_pro_response_note), '');
  v_business public.businesses;
  v_client_id uuid;
  v_appointment_id uuid;
begin
  if v_duration not between 5 and 720 then
    raise exception using errcode = '22023', message = 'invalid_input', hint = 'durationMinutes';
  end if;
  if v_price < 0 then
    raise exception using errcode = '22023', message = 'invalid_input', hint = 'priceCents';
  end if;
  -- She said yes to this time and this price: never another time, never more.
  if coalesce(p_starts_at, v_req.requested_starts_at) <> v_req.requested_starts_at
    or v_price > v_req.requested_price_cents then
    raise exception using errcode = 'P0001', message = 'booking_request_terms_changed';
  end if;

  -- First: its own hold is lifted.
  update public.booking_requests set
    status = 'approved', approved_starts_at = v_req.requested_starts_at,
    approved_duration_minutes = v_duration, approved_price_cents = v_price,
    pro_response_note = v_note, decided_at = now(), decided_by = auth.uid(), updated_at = now()
  where id = v_req.id;

  v_client_id := private.resolve_public_client(
    p_business_id, v_req.client_first_name, v_req.client_last_name, v_req.client_email, v_req.client_phone);
  insert into public.appointments (
    business_id, client_id, service_id, starts_at, ends_at, status, service_name_snapshot,
    duration_minutes_snapshot, buffer_minutes_snapshot, price_cents_snapshot, currency,
    client_first_name_snapshot, client_last_name_snapshot, client_email_snapshot, client_phone_snapshot,
    options_snapshot, internal_notes, created_by, service_address, service_postal_code, service_city,
    service_lat, service_lng, access_notes, arrival_window_minutes_snapshot, travel_fee_cents_snapshot
  ) values (
    p_business_id, v_client_id, v_req.service_id, v_req.requested_starts_at, v_ends_at, 'confirmed',
    v_req.service_name_snapshot, v_duration, v_req.buffer_minutes, v_price, v_req.currency,
    v_req.client_first_name, v_req.client_last_name, v_req.client_email, v_req.client_phone,
    v_req.options_snapshot,
    nullif(concat_ws(E'\n\n', 'Demande : ' || v_req.project_brief, 'Ma note : ' || v_note), ''), auth.uid(),
    -- As announced: her travel settings may have changed since.
    btrim(v_req.travel ->> 'address'), btrim(v_req.travel ->> 'postalCode'),
    nullif(btrim(v_req.travel ->> 'city'), ''), (v_req.travel ->> 'lat')::double precision,
    (v_req.travel ->> 'lng')::double precision, nullif(btrim(v_req.travel ->> 'accessNotes'), ''),
    coalesce((v_req.travel ->> 'arrivalWindowMinutes')::integer, 0),
    coalesce((v_req.travel ->> 'feeCents')::integer, 0)
  ) returning id into v_appointment_id;
  update public.booking_requests set appointment_id = v_appointment_id where id = v_req.id;

  -- The confirmation of a booking, as private.create_public_booking_at queues it.
  select * into v_business from public.businesses where id = p_business_id;
  insert into public.email_events
    (business_id, client_id, appointment_id, type, recipient_email, payload, dedupe_key)
  values (
    p_business_id, v_client_id, v_appointment_id, 'booking_confirmation', v_req.client_email,
    jsonb_build_object(
      'appointment_id', v_appointment_id, 'business_slug', v_business.slug,
      'business_name', v_business.name, 'timezone', v_business.timezone,
      'service_name', v_req.service_name_snapshot, 'options', v_req.options_snapshot,
      'starts_at', v_req.requested_starts_at, 'ends_at', v_ends_at,
      'local_starts_at', private.wall_clock(v_req.requested_starts_at, v_business.timezone),
      'local_ends_at', private.wall_clock(v_ends_at, v_business.timezone),
      'client_first_name', v_req.client_first_name),
    'booking_confirmation:' || v_appointment_id::text);

  return jsonb_build_object(
    'booking_request_id', v_req.id, 'appointment_id', v_appointment_id, 'status', 'approved',
    'starts_at', v_req.requested_starts_at, 'ends_at', v_ends_at,
    'duration_minutes', v_duration, 'price_cents', v_price);
end;
$$;

create or replace function public.decline_booking_request(
  p_business_id uuid, p_booking_request_id uuid, p_reason text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_req public.booking_requests := private.booking_request_to_answer(p_business_id, p_booking_request_id);
begin
  update public.booking_requests set
    status = 'declined', decline_reason = nullif(btrim(p_reason), ''),
    decided_at = now(), decided_by = auth.uid(), updated_at = now()
  where id = v_req.id;
  insert into private.booking_request_notices (request_id, kind) values (v_req.id, 'declined');
  return jsonb_build_object('booking_request_id', v_req.id, 'status', 'declined');
end;
$$;

revoke all on function private.booking_request_to_answer(uuid, uuid) from public, anon, authenticated;
revoke all on function public.create_booking_request(jsonb, text, jsonb, inet) from public, anon, authenticated;
revoke all on function public.booking_request_claim_notices(uuid) from public, anon, authenticated;
revoke all on function public.booking_request_settle_notice(uuid, text, timestamptz, boolean) from public, anon, authenticated;
revoke all on function public.booking_request_expire() from public, anon, authenticated;
grant execute on function public.create_booking_request(jsonb, text, jsonb, inet) to service_role;
grant execute on function public.booking_request_claim_notices(uuid) to service_role;
grant execute on function public.booking_request_settle_notice(uuid, text, timestamptz, boolean) to service_role;
grant execute on function public.booking_request_expire() to service_role;

-- ---------------------------------------------------------------------------
-- The waiting list books at once: never a service to be approved.
-- ---------------------------------------------------------------------------
create function private.waitlist_approval_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.services s where s.id = new.service_id and s.requires_approval) then
    raise exception using errcode = 'P0001', message = 'waitlist_unavailable';
  end if;
  return new;
end;
$$;
revoke all on function private.waitlist_approval_guard() from public, anon, authenticated;
create trigger waitlist_approval_guard before insert on private.waitlist_requests
  for each row execute function private.waitlist_approval_guard();

alter function private.waitlist_fits(private.waitlist_requests, timestamptz, timestamptz, text)
  rename to waitlist_fits_times;
create function private.waitlist_fits(
  p_request private.waitlist_requests, p_start timestamptz, p_end timestamptz, p_timezone text
)
returns boolean language sql stable set search_path = '' as $$
  select private.waitlist_fits_times(p_request, p_start, p_end, p_timezone) and not exists (
    select 1 from public.services s where s.id = p_request.service_id and s.requires_approval)
$$;
revoke all on function private.waitlist_fits(private.waitlist_requests, timestamptz, timestamptz, text)
  from public, anon, authenticated;

-- Small changes inside long functions, each found exactly once or refused.
do $do$
declare
  v_edit record;
  v_def text;
begin
  for v_edit in select * from (values
    ('public.get_public_catalog(text)',
     $q$'priceCents', s.price_cents,$q$,
     $q$'priceCents', s.price_cents,
                'requiresApproval', s.requires_approval,
                'photoPrompt', case when s.requires_approval and s.allow_photo_upload
                  then coalesce(s.photo_prompt, '') end,$q$),
    ('public.duplicate_service(uuid,uuid,uuid,text)',
     E'    display_order, category_id\n  )',
     E'    display_order, category_id, requires_approval, allow_photo_upload, photo_prompt\n  )'),
    ('public.duplicate_service(uuid,uuid,uuid,text)',
     E'    v_source.category_id\n  )',
     E'    v_source.category_id,\n    v_source.requires_approval,\n    v_source.allow_photo_upload,\n    v_source.photo_prompt\n  )'),
    ('private.privacy_export_later_data(uuid,uuid)',
     $q$'project',r.project_brief,$q$,
     $q$'project',r.project_brief,'travel',r.travel,$q$)
  ) as e(fn, old, new)
  loop
    v_def := pg_get_functiondef(v_edit.fn::regprocedure);
    if (length(v_def) - length(replace(v_def, v_edit.old, ''))) <> length(v_edit.old) then
      raise exception 'Unexpected body of %', v_edit.fn;
    end if;
    execute replace(v_def, v_edit.old, v_edit.new);
  end loop;
end;
$do$;
