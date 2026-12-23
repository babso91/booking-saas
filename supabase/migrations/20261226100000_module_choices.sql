-- Modules chosen per business: an option the owner turns off stops applying to
-- new bookings, never to appointments already made, and keeps the history.
--   1. Manual approval: a service that requires approval is booked only through
--      a request the professional approves (the public booking path refuses it,
--      before any payment); requests are only taken for such services. Pending
--      requests stay approvable after the option is turned off.
--   2. Project photos: accepted only on services that ask for them.
--   3. Loyalty: a paused programme stops earning, but clients keep spending the
--      points they already have.
--   4. Reminders: the owner turns the e-mail and SMS reminders of the day before
--      on or off. Turned off, a reminder not yet sent is dropped when its moment
--      comes; sent ones and the SMS quota are untouched.

-- 1. Manual approval -----------------------------------------------------------

-- Public bookings are the only appointments inserted without created_by
-- (approve_booking_request and the agenda record the professional).
create or replace function private.approval_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.created_by is null and exists (
    select 1 from public.services s
    where s.id = new.service_id and s.business_id = new.business_id and s.requires_approval
  ) then
    raise exception using errcode = 'P0001', message = 'approval_required', hint = 'serviceId';
  end if;
  return new;
end;
$$;
revoke all on function private.approval_guard() from public, anon, authenticated;
-- Named to run before zz_connect_guard: refused before a deposit is taken.
create or replace trigger approval_guard before insert on public.appointments
  for each row execute function private.approval_guard();

create or replace function private.booking_request_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.services s
    where s.id = new.service_id and s.business_id = new.business_id and s.requires_approval
  ) then
    raise exception using errcode = 'P0001', message = 'approval_not_required', hint = 'serviceId';
  end if;
  return new;
end;
$$;
revoke all on function private.booking_request_guard() from public, anon, authenticated;
create or replace trigger booking_request_guard before insert on public.booking_requests
  for each row execute function private.booking_request_guard();

-- create_booking_request read a currency the businesses table does not have
-- (it lives in business_settings): every request failed. Fixed here.
CREATE OR REPLACE FUNCTION public.create_booking_request(p_slug text, p_service_id uuid, p_requested_starts_at timestamp with time zone, p_first_name text, p_email text, p_request_id uuid, p_last_name text DEFAULT NULL::text, p_phone text DEFAULT NULL::text, p_project_brief text DEFAULT NULL::text, p_photos jsonb DEFAULT '[]'::jsonb, p_client_ip inet DEFAULT NULL::inet)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    coalesce((select st.currency from public.business_settings st where st.business_id = v_business.id), 'EUR'),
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
    'currency', coalesce((select st.currency from public.business_settings st where st.business_id = v_business.id), 'EUR'),
    'replayed', false
  );
end;
$function$;

-- 2. Project photos ------------------------------------------------------------

create or replace function private.booking_request_photo_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.booking_requests r
    join public.services s on s.id = r.service_id and s.business_id = r.business_id
    where r.id = new.booking_request_id and r.business_id = new.business_id
      and s.allow_photo_upload
  ) then
    raise exception using errcode = 'P0001', message = 'photos_not_allowed', hint = 'photos';
  end if;
  return new;
end;
$$;
revoke all on function private.booking_request_photo_guard() from public, anon, authenticated;
create or replace trigger booking_request_photo_guard before insert on public.booking_request_photos
  for each row execute function private.booking_request_photo_guard();

-- 3. Loyalty -------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.loyalty_redeem_reward(p_business_id uuid, p_client_id uuid, p_reward_id uuid, p_request_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_existing public.reward_redemptions%rowtype;
  v_program public.loyalty_programs%rowtype;
  v_reward public.rewards%rowtype;
  v_event_id uuid;
  v_redemption_id uuid := gen_random_uuid();
begin
  perform private.assert_agenda_access(p_business_id);

  if p_request_id is null then
    raise exception using errcode = '22023', message = 'invalid_input', hint = 'requestId';
  end if;
  if p_reward_id is null then
    raise exception using errcode = '22023', message = 'invalid_input', hint = 'rewardId';
  end if;

  perform private.loyalty_lock_client(p_business_id, p_client_id);

  -- After the lock: a concurrent retry of this request has committed.
  select r.* into v_existing
  from public.reward_redemptions r
  where r.business_id = p_business_id
    and r.request_id = p_request_id;

  if found then
    if v_existing.client_id <> p_client_id or v_existing.reward_id <> p_reward_id then
      raise exception using errcode = 'P0001', message = 'idempotency_conflict', hint = 'requestId';
    end if;
    return v_existing.id;
  end if;

  -- Shared lock: a concurrent (de)activation commits first or waits.
  select p.* into v_program
  from public.loyalty_programs p
  where p.business_id = p_business_id
  for share;

  if not found then
    raise exception using errcode = 'P0001', message = 'loyalty_program_inactive';
  end if;

  select w.* into v_reward
  from public.rewards w
  where w.id = p_reward_id
    and w.business_id = p_business_id
  for share;

  if not found then
    raise exception using errcode = 'P0002', message = 'reward_not_found', hint = 'rewardId';
  end if;
  if not v_reward.active
    or (v_reward.reward_type = 'free_service' and v_reward.service_id is null)
    or (v_reward.reward_type = 'fixed_discount' and v_reward.currency is null) then
    raise exception using errcode = 'P0001', message = 'reward_unavailable', hint = 'rewardId';
  end if;

  if private.loyalty_balance(p_business_id, p_client_id) < v_reward.points_required then
    raise exception using errcode = 'P0001', message = 'insufficient_points';
  end if;

  begin
    insert into public.loyalty_events (
      business_id, client_id, type, points_delta, reason, idempotency_key, created_by, details
    )
    values (
      p_business_id,
      p_client_id,
      'reward_redeemed',
      -v_reward.points_required,
      pg_catalog.left('Récompense : ' || v_reward.name, 500),
      'redemption:' || p_request_id::text,
      (select auth.uid()),
      pg_catalog.jsonb_build_object(
        'source', 'reward_redeemed',
        'redemptionId', v_redemption_id,
        'rewardId', v_reward.id,
        'rewardVersion', v_reward.version
      )
    )
    returning id into v_event_id;
  exception
    when unique_violation then
      -- The same request, committed meanwhile for another customer (a
      -- retry for this customer waits on the customer lock instead).
      raise exception using errcode = 'P0001', message = 'idempotency_conflict', hint = 'requestId';
  end;

  insert into public.reward_redemptions (
    id, business_id, reward_id, client_id, loyalty_event_id, points_spent,
    created_by, request_id, status
  )
  values (
    v_redemption_id, p_business_id, v_reward.id, p_client_id, v_event_id,
    v_reward.points_required, (select auth.uid()), p_request_id, 'issued'
  );

  return v_redemption_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.client_hub_loyalty(p_session_token text, p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_account private.client_hub_accounts := private.client_hub_session_account(p_session_token, pg_catalog.now());
  v_client uuid := private.client_hub_require_client(v_account, p_business_id);
  v_balance bigint := private.loyalty_balance(p_business_id, v_client);
  v_active boolean;
begin
  select coalesce(
    (select p.active from public.loyalty_programs p where p.business_id = p_business_id),
    false
  ) into v_active;

  return pg_catalog.jsonb_build_object(
    'programActive', v_active,
    'balance', v_balance,
    'rewards', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', w.id,
          'name', w.name,
          'description', w.description,
          'pointsRequired', w.points_required,
          'rewardType', w.reward_type,
          'rewardValue', w.reward_value,
          'currency', w.currency,
          'serviceName', s.name,
          'eligible', v_balance >= w.points_required
                      and not (w.reward_type = 'free_service' and w.service_id is null)
                      and not (w.reward_type = 'fixed_discount' and w.currency is null),
          'missingPoints', greatest(w.points_required - v_balance, 0)
        )
        order by w.points_required, w.name, w.id
      )
      from public.rewards w
      left join public.services s
        on s.id = w.service_id and s.business_id = w.business_id
      where w.business_id = p_business_id
        and w.active
    ), '[]'::jsonb),
    'issuedRewards', coalesce((
      select pg_catalog.jsonb_agg(r.item order by r.redeemed_at desc, r.id desc)
      from (
        select d.id, d.redeemed_at,
          pg_catalog.jsonb_build_object(
            'id', d.id,
            'status', d.status,
            'name', d.reward_name_snapshot,
            'rewardType', d.reward_type_snapshot,
            'rewardValue', d.reward_value_snapshot,
            'currency', d.reward_currency_snapshot,
            'serviceName', d.reward_service_name_snapshot,
            'pointsSpent', d.points_spent,
            'issuedAt', d.redeemed_at,
            'fulfilledAt', d.fulfilled_at,
            'cancelledAt', d.cancelled_at
          ) as item
        from public.reward_redemptions d
        where d.business_id = p_business_id
          and d.client_id = v_client
        order by d.redeemed_at desc, d.id desc
        limit 50
      ) r
    ), '[]'::jsonb)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.loyalty_client_summary(p_business_id uuid, p_client_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_balance bigint;
  v_active boolean;
begin
  perform private.assert_agenda_access(p_business_id);

  if not exists (
    select 1 from public.clients c
    where c.id = p_client_id and c.business_id = p_business_id
  ) then
    raise exception using errcode = 'P0002', message = 'client_not_found', hint = 'clientId';
  end if;

  v_balance := private.loyalty_balance(p_business_id, p_client_id);
  select coalesce(
    (select p.active from public.loyalty_programs p where p.business_id = p_business_id),
    false
  ) into v_active;

  return pg_catalog.jsonb_build_object(
    'clientId', p_client_id,
    'programActive', v_active,
    'balance', v_balance,
    'pointsCredited', (
      select coalesce(sum(e.points_delta), 0) from public.loyalty_events e
      where e.business_id = p_business_id and e.client_id = p_client_id and e.points_delta > 0
    ),
    'pointsDebited', (
      select coalesce(-sum(e.points_delta), 0) from public.loyalty_events e
      where e.business_id = p_business_id and e.client_id = p_client_id and e.points_delta < 0
    ),
    'issuedRedemptions', (
      select count(*) from public.reward_redemptions r
      where r.business_id = p_business_id and r.client_id = p_client_id and r.status = 'issued'
    ),
    'rewards', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'rewardId', w.id,
          'pointsRequired', w.points_required,
          'eligible', w.active and w.unavailable is null
                      and v_balance >= w.points_required,
          'missingPoints', greatest(w.points_required - v_balance, 0),
          'unavailableReason', case
            when not w.active then 'inactive'
            else w.unavailable
          end
        )
        order by w.points_required, w.name, w.id
      )
      from (
        select r.*,
          case
            when r.reward_type = 'free_service' and r.service_id is null then 'service_missing'
            when r.reward_type = 'fixed_discount' and r.currency is null then 'currency_missing'
          end as unavailable
        from public.rewards r
        where r.business_id = p_business_id
      ) w
    ), '[]'::jsonb)
  );
end;
$function$;

-- 4. Reminders -----------------------------------------------------------------

alter table public.business_settings
  add column if not exists email_reminders_enabled boolean not null default true,
  add column if not exists sms_reminders_enabled boolean not null default true;

create or replace function private.reminder_enabled(p_business_id uuid, p_channel text)
returns boolean language sql stable set search_path = '' as $$
  select coalesce((
    select case p_channel when 'sms' then s.sms_reminders_enabled else s.email_reminders_enabled end
    from public.business_settings s where s.business_id = p_business_id
  ), true)
$$;
revoke all on function private.reminder_enabled(uuid, text) from public, anon, authenticated;

-- Owner or admin, like set_booking_policy. null leaves a channel unchanged.
create or replace function public.set_reminder_settings(
  p_business_id uuid, p_email boolean default null, p_sms boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_row public.business_settings;
begin
  if (select auth.uid()) is null then
    raise exception using errcode = '42501', message = 'unauthenticated';
  end if;
  if p_business_id is null
    or not public.has_business_role(p_business_id, array['owner', 'admin']::public.business_member_role[]) then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  update public.business_settings st
  set email_reminders_enabled = coalesce(p_email, st.email_reminders_enabled),
      sms_reminders_enabled = coalesce(p_sms, st.sms_reminders_enabled)
  where st.business_id = p_business_id
  returning * into v_row;
  if not found then
    raise exception using errcode = 'P0002', message = 'business_not_found';
  end if;
  return pg_catalog.jsonb_build_object(
    'emailRemindersEnabled', v_row.email_reminders_enabled,
    'smsRemindersEnabled', v_row.sms_reminders_enabled);
end;
$$;
revoke all on function public.set_reminder_settings(uuid, boolean, boolean) from public, anon, authenticated;
grant execute on function public.set_reminder_settings(uuid, boolean, boolean) to authenticated;

CREATE OR REPLACE FUNCTION private.email_obsolete_reason(p_email email_events, p_appointment appointments, p_timezone text, p_now timestamp with time zone)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin
  if p_appointment.id is null then
    return 'appointment_missing';
  end if;
  if p_appointment.client_email_snapshot is null
    or p_email.recipient_email operator(extensions.<>)
       p_appointment.client_email_snapshot::extensions.citext then
    return 'recipient_changed';
  end if;

  if p_email.type = 'appointment_cancelled' then
    if p_appointment.status <> 'cancelled' then
      return 'appointment_not_cancelled';
    end if;
    if p_email.created_at < p_now - private.email_max_age() then
      return 'expired';
    end if;
    if p_appointment.starts_at <= p_now then
      return 'appointment_past';
    end if;
    return null;
  end if;

  if p_appointment.status = 'cancelled' then
    return 'appointment_cancelled';
  end if;
  if p_appointment.status <> 'confirmed' then
    return 'appointment_closed';
  end if;

  if p_email.type = 'appointment_reminder' then
    if (p_email.payload ->> 'starts_at') is null
      or (p_email.payload ->> 'starts_at')::timestamptz <> p_appointment.starts_at then
      return 'rescheduled';
    end if;
    if p_now >= p_appointment.starts_at - private.email_reminder_cutoff() then
      return 'reminder_too_late';
    end if;
    if not private.reminder_enabled(p_email.business_id, 'email') then
      return 'reminders_disabled';
    end if;
    return null;
  end if;

  if p_appointment.starts_at <= p_now then
    return 'appointment_past';
  end if;
  if p_email.created_at < p_now - private.email_max_age() then
    return 'expired';
  end if;
  -- A confirmation replaced by a change notice (the appointment moved
  -- before it went out, or while its delivery was unconfirmed): the
  -- notice gives the current details; the confirmation is never sent.
  if p_email.type = 'booking_confirmation' and exists (
    select 1
    from public.email_events e
    where e.appointment_id = p_email.appointment_id
      and e.business_id = p_email.business_id
      and e.type = 'appointment_changed'
      and e.status in ('pending', 'processing', 'sent')
  ) then
    return 'superseded';
  end if;
  if p_email.type = 'appointment_changed' and exists (
    select 1
    from public.email_events e
    where e.appointment_id = p_email.appointment_id
      and e.business_id = p_email.business_id
      and e.type = 'appointment_changed'
      and e.id <> p_email.id
      and e.created_at > p_email.created_at
      and e.status in ('pending', 'processing', 'sent')
  ) then
    return 'superseded';
  end if;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION private.sms_next_candidates_at(p_now timestamp with time zone, p_limit integer, p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_now timestamptz := p_now;
  v_limit integer := greatest(1, least(coalesce(p_limit, 20), 50));
  v_result jsonb;
begin
  -- With no documented provider idempotency, interruption after reservation
  -- means unknown delivery. Never move a sending row back to pending.
  with expired as (
    select o.appointment_id, o.kind
    from public.sms_outbox o
    where o.state = 'sending' and o.reserved_at < v_now - interval '2 minutes'
      and (p_business_id is null or o.business_id = p_business_id)
    order by o.reserved_at
    limit 100
    for update skip locked
  ), closed as (
    update public.sms_outbox o set state = 'unknown', finished_at = v_now
    from expired x where (o.appointment_id, o.kind) = (x.appointment_id, x.kind)
    returning o.appointment_id, o.kind
  )
  update public.sms_ledger l set outcome = 'unknown'
  from closed c where (l.appointment_id, l.kind) = (c.appointment_id, c.kind);

  select coalesce(pg_catalog.jsonb_agg(d.id order by d.starts_at, d.id), '[]'::jsonb)
  into v_result
  from (
    select a.id, a.starts_at
    from public.appointments a
    join public.businesses b on b.id = a.business_id
    join private.platform_subscriptions s on s.business_id = a.business_id
    left join public.business_sms_quotas q on q.business_id = a.business_id
    left join public.sms_outbox o on o.appointment_id = a.id and o.kind = 'reminder_j1'
    where a.status = 'confirmed'
      and a.starts_at > v_now and a.starts_at < v_now + interval '2 days'
      and (p_business_id is null or a.business_id = p_business_id)
      and (o.state is null or o.state = 'pending')
      and private.sms_mobile_fr(a.client_phone_snapshot) is not null
      and private.sms_included(private.sms_plan(s, v_now)) > 0
      and private.reminder_enabled(a.business_id, 'sms')
      and (
        q.business_id is null or q.bonus_remaining > 0
        or q.period_start < private.sms_month(v_now)
        or (q.period_start = private.sms_month(v_now)
            and q.included_used < private.sms_included(private.sms_plan(s, v_now)))
      )
      and private.email_reminder_at(a.starts_at, b.timezone)
            between v_now - interval '30 minutes' and v_now
    order by a.starts_at, a.id
    limit v_limit
  ) d;

  insert into public.sms_outbox(appointment_id, business_id)
  select a.id, a.business_id
  from pg_catalog.jsonb_array_elements_text(v_result) as id(value)
  join public.appointments a on a.id = id.value::uuid
  order by a.id
  -- Both the primary key and the tenant-scoped foreign-key target are unique.
  on conflict do nothing;
  return v_result;
end;
$function$;

CREATE OR REPLACE FUNCTION private.sms_reserve_reminder_at(p_appointment_id uuid, p_now timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_now timestamptz;
  v_month date;
  v_outbox public.sms_outbox;
  v_appointment public.appointments;
  v_subscription private.platform_subscriptions;
  v_plan text;
  v_quota public.business_sms_quotas;
  v_included integer;
  v_used integer;
  v_due timestamptz;
  v_phone text;
  v_timezone text;
  v_business_name text;
  v_bucket text;
begin
  select o.* into v_outbox from public.sms_outbox o
  where o.appointment_id = p_appointment_id and o.kind = 'reminder_j1' and o.state = 'pending'
  for update;
  if not found then return null; end if;

  select a.* into v_appointment from public.appointments a
  where a.id = p_appointment_id and a.business_id = v_outbox.business_id for share;
  if not found or v_appointment.status <> 'confirmed' then return null; end if;
  if not private.reminder_enabled(v_outbox.business_id, 'sms') then return null; end if;
  select b.timezone, b.name into v_timezone, v_business_name
  from public.businesses b where b.id = v_outbox.business_id;
  v_phone := private.sms_mobile_fr(v_appointment.client_phone_snapshot);
  if v_phone is null then return null; end if;

  select * into v_subscription from private.platform_subscriptions
  where business_id = v_outbox.business_id for share;
  if not found then return null; end if;
  insert into public.business_sms_quotas(business_id, period_start)
  values (v_outbox.business_id, private.sms_month(coalesce(p_now, pg_catalog.clock_timestamp())))
  on conflict do nothing;
  select q.* into v_quota from public.business_sms_quotas q
  where q.business_id = v_outbox.business_id for update;
  if not found then return null; end if;
  v_now := coalesce(p_now, pg_catalog.clock_timestamp());
  v_month := private.sms_month(v_now);
  v_due := private.email_reminder_at(v_appointment.starts_at, v_timezone);
  v_plan := private.sms_plan(v_subscription, v_now);
  v_included := private.sms_included(v_plan);
  if v_included = 0 or v_quota.period_start > v_month
    or v_due is null or v_due > v_now or v_due < v_now - interval '30 minutes'
    or v_appointment.starts_at <= v_now then return null; end if;

  v_used := case when v_quota.period_start = v_month then v_quota.included_used else 0 end;
  if v_used < v_included then
    v_bucket := 'included';
  elsif v_quota.bonus_remaining > 0 then
    v_bucket := 'bonus';
  else
    return null;
  end if;

  update public.business_sms_quotas
  set period_start = v_month,
      included_used = v_used + case when v_bucket = 'included' then 1 else 0 end,
      bonus_remaining = bonus_remaining - case when v_bucket = 'bonus' then 1 else 0 end
  where business_id = v_outbox.business_id;

  update public.sms_outbox set state = 'sending', reserved_at = v_now
  where appointment_id = p_appointment_id and kind = v_outbox.kind;
  insert into public.sms_ledger(appointment_id, kind, business_id, period_start, bucket)
  values (p_appointment_id, v_outbox.kind, v_outbox.business_id, v_month, v_bucket);

  return pg_catalog.jsonb_build_object(
    'appointmentId', p_appointment_id,
    'businessId', v_outbox.business_id,
    'recipient', v_phone,
    'businessName', v_business_name,
    'sender', case when v_plan = 'signature' then coalesce(v_quota.custom_sender, 'HIGANI') else 'HIGANI' end,
    'localStartsAt', pg_catalog.to_char(v_appointment.starts_at at time zone v_timezone, 'DD/MM/YYYY "a" HH24:MI')
  );
end;
$function$;
