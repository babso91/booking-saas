-- Home visit mode (#186), the two server pieces the client journey needs.
-- 1. get_public_travel_config lists the services done at home that her
--    clients can book online: mobile_service_ids (empty when the mode is off).
-- 2. Public slots, the booking check and the quote keep the pro's travel
--    time (business_travel_settings.travel_buffer_minutes) after a mobile
--    service when her mode is on, never less than the usual buffer. Same
--    rule as effectiveTravelBufferMinutes (travel-matching.ts). The stored
--    buffer_minutes_snapshot carries it, so the next slots and a later
--    reschedule respect it too.
-- 3. services.version moves when is_mobile changes (the slots change).
-- Each function below is its definition at 20261222100000 with only the
-- buffer argument (or the travel config field, or the version tuple) changed.

create or replace function private.travel_buffer_minutes(
  p_business_id uuid,
  p_service_id uuid,
  p_base integer
)
returns integer
language sql
stable
set search_path = ''
as $$
  select greatest(
    p_base,
    coalesce((
      select t.travel_buffer_minutes
      from public.business_travel_settings t
      join public.services s on s.business_id = t.business_id
      where t.business_id = p_business_id
        and s.id = p_service_id
        and s.is_mobile
        and t.enabled
    ), p_base)
  );
$$;

revoke all on function private.travel_buffer_minutes(uuid, uuid, integer) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.available_slots(p_business_id uuid, p_service_id uuid, p_date date, p_now timestamp with time zone, p_option_choice_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS TABLE(starts_at timestamp with time zone, ends_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_timezone text;
  v_duration integer;
  v_step integer;
  v_buffer integer;
  v_notice integer;
  v_max_days integer;
  v_quote record;
begin
  select
    b.timezone,
    s.duration_minutes,
    st.slot_interval_minutes,
    st.buffer_minutes,
    st.minimum_booking_notice_minutes,
    st.maximum_booking_advance_days
  into v_timezone, v_duration, v_step, v_buffer, v_notice, v_max_days
  from public.businesses b
  join public.business_settings st on st.business_id = b.id
  join public.services s on s.business_id = b.id
  left join public.service_categories c on c.id = s.category_id
  where b.id = p_business_id
    and s.id = p_service_id
    and s.active
    and (s.category_id is null or c.visible);

  if not found then
    return;
  end if;

  select * into v_quote from private.quote_options(p_business_id, p_service_id, p_option_choice_ids);
  v_duration := v_duration + v_quote.duration_delta_minutes;
  if v_duration > 720 then
    raise exception using errcode = '22023', message = 'duration_too_long', hint = 'optionChoiceIds';
  end if;

  return query
  select slot.starts_at, slot.ends_at
  from private.compute_available_slots(
    p_business_id, p_date, p_now, v_timezone,
    v_duration, v_step, private.travel_buffer_minutes(p_business_id, p_service_id, v_buffer), v_notice, v_max_days
  ) slot;
end;
$function$;

CREATE OR REPLACE FUNCTION private.create_public_booking_at(p_now timestamp with time zone, p_slug text, p_service_id uuid, p_starts_at timestamp with time zone, p_first_name text, p_email text, p_last_name text DEFAULT NULL::text, p_phone text DEFAULT NULL::text, p_request_id uuid DEFAULT NULL::uuid, p_client_ip inet DEFAULT NULL::inet, p_option_choice_ids uuid[] DEFAULT NULL::uuid[], p_expected_price_cents integer DEFAULT NULL::integer, p_expected_duration_minutes integer DEFAULT NULL::integer, p_quote_ref text DEFAULT NULL::text)
 RETURNS TABLE(appointment_id uuid, starts_at timestamp with time zone, ends_at timestamp with time zone, timezone text, service_name text, duration_minutes integer, price_cents integer, currency text, business_name text, status text, replayed boolean, options jsonb)
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_business_id uuid;
  v_business_slug text;
  v_business_name text;
  v_timezone text;
  v_currency text;
  v_step integer;
  v_buffer integer;
  v_notice integer;
  v_max_days integer;
  v_service_name text;
  v_duration integer;
  v_price integer;
  v_first_name text := pg_catalog.btrim(p_first_name);
  v_last_name text := nullif(pg_catalog.btrim(p_last_name), '');
  v_email text := private.canonical_email(p_email);
  v_phone text := nullif(pg_catalog.btrim(p_phone), '');
  v_ends_at timestamptz;
  v_client_id uuid;
  v_appointment_id uuid;
  v_fingerprint text;
  v_existing record;
  v_network text;
  v_network_key text;
  v_email_key text;
  v_choice_ids uuid[] := private.sorted_ids(p_option_choice_ids);
  v_quote record;
  v_offer record;
begin
  if v_first_name is null or pg_catalog.char_length(v_first_name) not between 1 and 120 then
    raise exception using errcode = '22023', message = 'invalid_first_name', hint = 'firstName';
  end if;
  if v_last_name is not null and pg_catalog.char_length(v_last_name) > 120 then
    raise exception using errcode = '22023', message = 'invalid_last_name', hint = 'lastName';
  end if;
  if v_email is null
    or pg_catalog.char_length(v_email) > 254
    or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception using errcode = '22023', message = 'invalid_email', hint = 'email';
  end if;
  if v_phone is not null and v_phone !~ '^\+?[0-9 ().-]{6,30}$' then
    raise exception using errcode = '22023', message = 'invalid_phone', hint = 'phone';
  end if;
  if p_starts_at is null then
    raise exception using errcode = '22023', message = 'invalid_starts_at', hint = 'startsAt';
  end if;

  v_business_id := private.business_id_by_slug(p_slug);

  if v_business_id is null then
    raise exception using errcode = 'P0002', message = 'business_not_found';
  end if;

  -- 1. Serialise with every other write to this schedule (bookings, blocks,
  --    weekly hours). Statements below run on snapshots taken after the lock.
  perform private.lock_business_schedule(v_business_id);

  -- 2a. A request already processed (a retry after a lost answer, a double
  --     submission): answered from its appointment, nothing is written,
  --     whatever the availability now. Under the schedule lock, so a
  --     concurrent identical request waits for the first and lands here.
  if p_request_id is not null then
    v_fingerprint := pg_catalog.encode(
      pg_catalog.sha256(pg_catalog.convert_to(
        (pg_catalog.jsonb_build_object(
          'kind', 'public_booking',
          'service_id', p_service_id,
          'starts_at', extract(epoch from p_starts_at),
          'first_name', v_first_name,
          'last_name', v_last_name,
          'email', v_email,
          'phone', v_phone
        )
        -- Only when answers are given: a request without any keeps the
        -- fingerprint it had before options existed.
        || case when pg_catalog.cardinality(v_choice_ids) > 0
             then pg_catalog.jsonb_build_object('option_choice_ids', pg_catalog.to_jsonb(v_choice_ids))
             else '{}'::jsonb end
        -- Only with a quote (R4-03): the same keeps the same fingerprint.
        || case when p_quote_ref is not null
             then pg_catalog.jsonb_build_object('quote_ref', p_quote_ref)
             else '{}'::jsonb end
        )::text,
        'UTF8'
      )),
      'hex'
    );

    select a.id, a.creation_request_fingerprint, a.starts_at, a.ends_at,
           a.status::text as status, a.service_name_snapshot,
           a.duration_minutes_snapshot, a.price_cents_snapshot, a.currency,
           a.options_snapshot,
           b.name as business_name, b.timezone
    into v_existing
    from public.appointments a
    join public.businesses b on b.id = a.business_id
    where a.business_id = v_business_id
      and a.creation_request_id = p_request_id;

    if found then
      if v_existing.creation_request_fingerprint is distinct from v_fingerprint then
        raise exception using errcode = 'P0001', message = 'idempotency_conflict', hint = 'requestId';
      end if;
      return query
      select
        v_existing.id, v_existing.starts_at, v_existing.ends_at,
        v_existing.timezone, v_existing.service_name_snapshot,
        v_existing.duration_minutes_snapshot, v_existing.price_cents_snapshot,
        v_existing.currency, v_existing.business_name,
        v_existing.status, true, v_existing.options_snapshot;
      return;
    end if;
  end if;

  -- 2b. Abuse limits on new bookings (never on replays), counted in
  --     private.public_booking_log within this transaction. The network
  --     identity is the caller's address as the trusted ingress gave it to
  --     the route: one IPv4 address, or one IPv6 /64 (what a single
  --     subscriber usually holds). Identities are stored as keyed HMACs
  --     (private.abuse_key), never in clear:
  --       - per network: 5 per rolling hour and 15 per 24 hours, all
  --         businesses;
  --       - per network in this business: 3 per 24 hours;
  --       - per customer email in this business: 10 per 24 hours (an email
  --         is cheap to vary: a secondary limit only).
  --     One answer for all of them (rate_limited): nothing tells which one,
  --     nor whether the email is known.
  if p_client_ip is not null then
    v_network := case
      when pg_catalog.family(p_client_ip) = 4
        then pg_catalog.host(p_client_ip)
      else pg_catalog.network(pg_catalog.set_masklen(p_client_ip, 64))::text
    end;
    v_network_key := private.abuse_key('network:' || v_network);
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('public_booking_network:' || v_network_key, 0)
    );
  end if;
  v_email_key := private.abuse_key('email:' || v_email);

  if (
    v_network_key is not null
    and (
      (
        select pg_catalog.count(*)
        from private.public_booking_log l
        where l.network_key = v_network_key
          and l.created_at > p_now - interval '1 hour'
      ) >= 5
      or (
        select pg_catalog.count(*)
        from private.public_booking_log l
        where l.network_key = v_network_key
          and l.created_at > p_now - interval '24 hours'
      ) >= 15
      or (
        select pg_catalog.count(*)
        from private.public_booking_log l
        where l.network_key = v_network_key
          and l.business_id = v_business_id
          and l.created_at > p_now - interval '24 hours'
      ) >= 3
    )
  ) or (
    select pg_catalog.count(*)
    from private.public_booking_log l
    where l.business_id = v_business_id
      and l.email_key = v_email_key
      and l.created_at > p_now - interval '24 hours'
  ) >= 10 then
    raise exception using errcode = 'P0001', message = 'rate_limited';
  end if;

  -- 2. Read business, settings and service once and lock them in share mode
  --    until commit: a concurrent change either commits before (and is read
  --    here) or waits for this transaction. These values are the only ones
  --    used for validation, occupied window and insertion.
  select
    b.slug::text, b.name, b.timezone,
    st.currency, st.slot_interval_minutes, st.buffer_minutes,
    st.minimum_booking_notice_minutes, st.maximum_booking_advance_days,
    s.name, s.duration_minutes, s.price_cents
  into
    v_business_slug, v_business_name, v_timezone,
    v_currency, v_step, v_buffer, v_notice, v_max_days,
    v_service_name, v_duration, v_price
  from public.businesses b
  join public.business_settings st on st.business_id = b.id
  join public.services s on s.business_id = b.id
  where b.id = v_business_id
    and s.id = p_service_id
    and s.active
  for share of b, st, s;

  -- Bookable online: active, in no category or a visible one. Category
  -- and option writes take the schedule lock held here: they come before
  -- this read or after this commit.
  if not found or not private.service_publicly_bookable(v_business_id, p_service_id) then
    raise exception using errcode = 'P0002', message = 'service_not_found';
  end if;

  -- Home visit (#186): a mobile service keeps at least the pro's travel
  -- time after it. Validation and the stored snapshot use the same value.
  v_buffer := private.travel_buffer_minutes(v_business_id, p_service_id, v_buffer);

  -- 2c. Price and duration from her answers, by the server's rule only.
  select * into v_quote
  from private.quote_options(v_business_id, p_service_id, v_choice_ids);
  v_duration := v_duration + v_quote.duration_delta_minutes;
  v_price := v_price + v_quote.price_delta_cents;
  if v_duration > 720 then
    raise exception using errcode = '22023', message = 'duration_too_long', hint = 'optionChoiceIds';
  end if;

  -- 2d. Her quote (R4-03): checked again now, its offer's quota consumed
  --     under the schedule lock (lock order: schedule, then the offer's
  --     row). Nothing matches any more: quote_changed; quota gone:
  --     promotion_exhausted. Never the base price silently.
  if p_quote_ref is not null then
    select * into v_offer
    from private.offer_apply(
      v_business_id, p_quote_ref, p_service_id, v_choice_ids, p_starts_at,
      v_price, v_duration, v_currency, v_timezone, p_now
    );
    v_price := v_offer.total_cents;
  end if;

  -- What she was shown, when the client says it: a price or a duration
  -- that changed since is refused, never booked silently.
  if (p_expected_price_cents is not null and p_expected_price_cents <> v_price)
    or (p_expected_duration_minutes is not null and p_expected_duration_minutes <> v_duration) then
    raise exception using errcode = 'P0001', message = 'quote_changed';
  end if;

  -- 3. Validate the requested start with exactly those values, on the real
  --    civil day that contains it (the day the listing attributed it to).
  if not exists (
    select 1
    from private.compute_available_slots(
      v_business_id,
      private.local_date_of(p_starts_at, v_timezone),
      p_now,
      v_timezone,
      v_duration,
      v_step,
      v_buffer,
      v_notice,
      v_max_days
    ) slot
    where slot.starts_at = p_starts_at
  ) then
    raise exception using errcode = 'P0001', message = 'slot_unavailable';
  end if;

  v_ends_at := p_starts_at + pg_catalog.make_interval(mins => v_duration);

  -- The customer of this business with this email: an existing record is
  -- linked as it is, never completed nor changed by an unverified visitor
  -- (private.resolve_public_client); a new one is created.
  v_client_id := private.resolve_public_client(
    v_business_id, v_first_name, v_last_name, v_email, v_phone
  );

  -- 4. Insert with the same values. The exclusion constraint and the schedule
  --    triggers remain the final guarantees.
  begin
    insert into public.appointments (
      business_id,
      client_id,
      service_id,
      starts_at,
      ends_at,
      status,
      service_name_snapshot,
      duration_minutes_snapshot,
      price_cents_snapshot,
      currency,
      buffer_minutes_snapshot,
      client_first_name_snapshot,
      client_last_name_snapshot,
      client_email_snapshot,
      client_phone_snapshot,
      creation_request_id,
      creation_request_fingerprint,
      options_snapshot
    )
    values (
      v_business_id,
      v_client_id,
      p_service_id,
      p_starts_at,
      v_ends_at,
      'confirmed',
      v_service_name,
      v_duration,
      v_price,
      v_currency,
      v_buffer,
      v_first_name,
      v_last_name,
      v_email,
      v_phone,
      p_request_id,
      v_fingerprint,
      v_quote.options
    )
    returning id into v_appointment_id;
  exception
    when exclusion_violation then
      raise exception using errcode = 'P0001', message = 'slot_unavailable';
    when raise_exception then
      if sqlerrm = 'schedule_conflict' then
        raise exception using errcode = 'P0001', message = 'slot_unavailable';
      end if;
      raise;
  end;

  -- (Nested: PL/pgSQL evaluates both sides of AND, and v_offer is only
  -- assigned with a quote.)
  if p_quote_ref is not null then
    if v_offer.promotion_id is not null then
      insert into private.promotion_consumptions (
        appointment_id, business_id, promotion_id, promotion_version, discount_cents
      ) values (
        v_appointment_id, v_business_id, v_offer.promotion_id, v_offer.promotion_version,
        v_offer.discount_cents
      );
    end if;
  end if;

  insert into public.email_events (
    business_id,
    client_id,
    appointment_id,
    type,
    recipient_email,
    payload,
    dedupe_key
  )
  values (
    v_business_id,
    v_client_id,
    v_appointment_id,
    'booking_confirmation',
    v_email,
    pg_catalog.jsonb_build_object(
      'appointment_id', v_appointment_id,
      'business_slug', v_business_slug,
      'business_name', v_business_name,
      'timezone', v_timezone,
      'service_name', v_service_name,
      'options', v_quote.options,
      'starts_at', p_starts_at,
      'ends_at', v_ends_at,
      'local_starts_at', private.wall_clock(p_starts_at, v_timezone),
      'local_ends_at', private.wall_clock(v_ends_at, v_timezone),
      'client_first_name', v_first_name
    ),
    'booking_confirmation:' || v_appointment_id::text
  );

  insert into private.public_booking_log (business_id, network_key, email_key, created_at)
  values (v_business_id, v_network_key, v_email_key, p_now);

  -- Retention: entries older than the longest window (24 h) plus a margin
  -- are useless; a bounded batch goes with each booking (index on
  -- created_at), and private.purge_public_booking_log does the rest.
  perform private.purge_public_booking_log(p_now - interval '48 hours', 100);

  return query
  select
    v_appointment_id,
    p_starts_at,
    v_ends_at,
    v_timezone,
    v_service_name,
    v_duration,
    v_price,
    v_currency,
    v_business_name,
    'confirmed'::text,
    false,
    v_quote.options;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_public_availability(p_slug text, p_service_id uuid, p_date date, p_option_choice_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_business_id uuid := private.business_id_by_slug(p_slug);
  v_offer record;
  v_quote record;
  v_duration integer;
begin
  if v_business_id is null then
    raise exception using errcode = 'P0002', message = 'business_not_found';
  end if;
  if not private.service_publicly_bookable(v_business_id, p_service_id) then
    raise exception using errcode = 'P0002', message = 'service_not_found';
  end if;

  select
    b.timezone, s.name, s.duration_minutes, s.price_cents,
    st.currency, st.slot_interval_minutes, st.buffer_minutes,
    st.minimum_booking_notice_minutes, st.maximum_booking_advance_days
  into v_offer
  from public.businesses b
  join public.business_settings st on st.business_id = b.id
  join public.services s on s.business_id = b.id
  where b.id = v_business_id and s.id = p_service_id;

  select * into v_quote from private.quote_options(v_business_id, p_service_id, p_option_choice_ids);
  v_duration := v_offer.duration_minutes + v_quote.duration_delta_minutes;
  if v_duration > 720 then
    raise exception using errcode = '22023', message = 'duration_too_long', hint = 'optionChoiceIds';
  end if;

  return pg_catalog.jsonb_build_object(
    'quote', pg_catalog.jsonb_build_object(
      'serviceName', v_offer.name,
      'durationMinutes', v_duration,
      'priceCents', v_offer.price_cents::bigint + v_quote.price_delta_cents,
      'currency', v_offer.currency,
      'options', v_quote.options
    ),
    'slots', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'startsAt', slot.starts_at,
          'endsAt', slot.ends_at,
          'localStartsAt', private.wall_clock(slot.starts_at, v_offer.timezone),
          'localEndsAt', private.wall_clock(slot.ends_at, v_offer.timezone)
        )
        order by slot.starts_at
      )
      from private.compute_available_slots(
        v_business_id, p_date, pg_catalog.now(), v_offer.timezone, v_duration,
        v_offer.slot_interval_minutes, private.travel_buffer_minutes(v_business_id, p_service_id, v_offer.buffer_minutes),
        v_offer.minimum_booking_notice_minutes, v_offer.maximum_booking_advance_days
      ) slot
    ), '[]'::jsonb)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.offer_quote(p_slug text, p_service_id uuid, p_option_choice_ids uuid[], p_starts_at timestamp with time zone, p_coupon text, p_client_ip inet)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_business_id uuid := private.business_id_by_slug(p_slug);
  v_choice_ids uuid[] := private.sorted_ids(p_option_choice_ids);
  v_service public.services%rowtype;
  v_settings public.business_settings%rowtype;
  v_timezone text;
  v_quote record;
  v_base integer;
  v_options integer;
  v_basis integer;
  v_duration integer;
  v_coupon text := pg_catalog.upper(nullif(pg_catalog.btrim(p_coupon), ''));
  v_promotion private.promotions;
  v_discount integer := 0;
  v_ref text;
  v_valid_until timestamptz := pg_catalog.now() + interval '10 minutes';
  v_network_key text;
  v_source text;
begin
  if v_business_id is null then
    raise exception using errcode = 'P0002', message = 'business_not_found';
  end if;
  if p_starts_at is null then
    raise exception using errcode = '22023', message = 'invalid_starts_at', hint = 'startsAt';
  end if;
  if not private.service_publicly_bookable(v_business_id, p_service_id) then
    raise exception using errcode = 'P0002', message = 'service_not_found';
  end if;
  select s.* into v_service from public.services s where s.id = p_service_id;
  select st.* into v_settings from public.business_settings st where st.business_id = v_business_id;
  select b.timezone into v_timezone from public.businesses b where b.id = v_business_id;
  select * into v_quote from private.quote_options(v_business_id, p_service_id, v_choice_ids);
  v_base := v_service.price_cents;
  v_options := v_quote.price_delta_cents;
  v_basis := v_base + v_options;
  v_duration := v_service.duration_minutes + v_quote.duration_delta_minutes;
  if v_duration > 720 then
    raise exception using errcode = '22023', message = 'duration_too_long', hint = 'optionChoiceIds';
  end if;

  -- The slot must be one she can book now.
  if not exists (
    select 1
    from private.compute_available_slots(
      v_business_id, private.local_date_of(p_starts_at, v_timezone), pg_catalog.now(), v_timezone,
      v_duration, v_settings.slot_interval_minutes, private.travel_buffer_minutes(v_business_id, p_service_id, v_settings.buffer_minutes),
      v_settings.minimum_booking_notice_minutes, v_settings.maximum_booking_advance_days
    ) slot
    where slot.starts_at = p_starts_at
  ) then
    raise exception using errcode = 'P0001', message = 'slot_unavailable';
  end if;

  if v_coupon is not null then
    if p_client_ip is not null then
      v_network_key := private.abuse_key('network:' || case
        when pg_catalog.family(p_client_ip) = 4 then pg_catalog.host(p_client_ip)
        else pg_catalog.network(pg_catalog.set_masklen(p_client_ip, 64))::text
      end);
      -- Serialised per network, as the booking's own limits (2b).
      perform pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended('offer_code:' || v_network_key, 0)
      );
      if (select pg_catalog.count(*) from private.offer_code_log l
          where l.network_key = v_network_key
            and l.created_at > pg_catalog.now() - interval '1 hour') >= 20 then
        raise exception using errcode = 'P0001', message = 'rate_limited';
      end if;
    end if;
    select p.* into v_promotion from private.promotions p
    where p.business_id = v_business_id and p.code = v_coupon
      and (p.quota_limit is null or p.quota_used < p.quota_limit)
      and private.promotion_applies(p, p_service_id, p_starts_at, v_basis, v_settings.currency, v_timezone, pg_catalog.now());
    if v_promotion.id is null then
      -- Answered, not raised: the refusal must stay in the log.
      if v_network_key is not null then
        insert into private.offer_code_log (network_key, business_id) values (v_network_key, v_business_id);
        delete from private.offer_code_log l
        where l.ctid in (
          select l2.ctid from private.offer_code_log l2
          where l2.created_at < pg_catalog.now() - interval '2 hours' limit 100
        );
      end if;
      return pg_catalog.jsonb_build_object('error', 'coupon_refused');
    end if;
    v_source := 'code';
  else
    select p.* into v_promotion from private.promotions p
    where p.business_id = v_business_id and p.kind = 'offer'
      and (p.quota_limit is null or p.quota_used < p.quota_limit)
      and private.promotion_applies(p, p_service_id, p_starts_at, v_basis, v_settings.currency, v_timezone, pg_catalog.now())
    order by private.promotion_discount(p, v_basis) desc, p.created_at, p.id
    limit 1;
    if v_promotion.id is not null then
      v_source := 'offer';
    end if;
  end if;
  if v_promotion.id is not null then
    v_discount := private.promotion_discount(v_promotion, v_basis);
  end if;

  v_ref := pg_catalog.translate(
    pg_catalog.encode(extensions.gen_random_bytes(12), 'base64'), '+/', '-_'
  );
  insert into private.offer_quotes (
    ref, business_id, service_id, choice_ids, starts_at, promotion_id, promotion_version,
    basis_cents, discount_cents, total_cents, currency, duration_minutes, valid_until
  ) values (
    v_ref, v_business_id, p_service_id, v_choice_ids, p_starts_at, v_promotion.id,
    v_promotion.version, v_basis, v_discount, v_basis - v_discount, v_settings.currency,
    v_duration, v_valid_until
  );
  -- Retention: expired quotes go, a bounded batch at a time.
  delete from private.offer_quotes q
  where q.ref in (
    select q2.ref from private.offer_quotes q2
    where q2.valid_until < pg_catalog.now() - interval '1 day' limit 100
  );

  return pg_catalog.jsonb_build_object(
    'quoteRef', v_ref,
    'startsAt', p_starts_at,
    'baseCents', v_base,
    'optionsCents', v_options,
    'discountCents', v_discount,
    'totalCents', v_basis - v_discount,
    'currency', v_settings.currency,
    'durationMinutes', v_duration,
    'depositCents', null,
    'validUntil', v_valid_until,
    'discountLabel', v_promotion.label,
    'discountSource', v_source
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_public_travel_config(p_slug text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      'zones', '[]'::jsonb,
      'mobile_service_ids', '[]'::jsonb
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
    'zones', v_zones,
    -- Services done at home that her clients can book online.
    'mobile_service_ids', coalesce((
      select pg_catalog.jsonb_agg(s.id order by s.display_order, s.name, s.id)
      from public.services s
      where s.business_id = v_business_id
        and s.is_mobile
        and private.service_publicly_bookable(v_business_id, s.id)
    ), '[]'::jsonb)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION private.set_service_version()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'INSERT' then
    new.version := 1;
  elsif (
    new.business_id, new.name, new.description, new.duration_minutes,
    new.price_cents, new.active, new.category_id, new.options_revision,
    new.is_mobile
  ) is distinct from (
    old.business_id, old.name, old.description, old.duration_minutes,
    old.price_cents, old.active, old.category_id, old.options_revision,
    old.is_mobile
  ) then
    new.version := old.version + 1;
  else
    new.version := old.version;
  end if;
  return new;
end;
$function$;
