-- A home visit paid online (20261221100000_client_payments_stripe_connect)
-- was booked without its address: private.connect_book ignored the booking's
-- `travel`. The address is now checked when the checkout starts, before any
-- payment, and written with the appointment when the payment is confirmed
-- (as create_public_booking_with_travel, 20261225100000). Any other service
-- ignores `travel`.
create or replace function private.connect_book(b jsonb, ip inet)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_business_id uuid := private.business_id_by_slug(b ->> 'slug');
  v_travel jsonb := b -> 'travel';
  v_postal_code text := pg_catalog.btrim(coalesce(v_travel ->> 'postalCode', ''));
  v_mobile boolean;
  v_weekday integer;
  v_appointment_id uuid;
begin
  select exists (
    select 1
    from public.services s
    join public.business_travel_settings t on t.business_id = s.business_id
    where s.id = (b ->> 'serviceId')::uuid and s.business_id = v_business_id
      and s.is_mobile and t.enabled
  ) into v_mobile;

  if v_mobile then
    if pg_catalog.btrim(coalesce(v_travel ->> 'address', '')) = '' then
      raise exception using errcode = '22023', message = 'travel_address_required', hint = 'travel';
    end if;
    if pg_catalog.char_length(pg_catalog.btrim(v_travel ->> 'address')) not between 4 and 300 then
      raise exception using errcode = '22023', message = 'invalid_service_address', hint = 'travel';
    end if;
    if v_postal_code !~ '^[0-9]{5}$' then
      raise exception using errcode = '22023', message = 'invalid_service_postal_code', hint = 'travel';
    end if;
    -- The day's rounds, as attach_appointment_travel_details checks them:
    -- there it is too late, she has paid.
    select extract(dow from ((b ->> 'startsAt')::timestamptz at time zone z.timezone))::integer
      into v_weekday
    from public.businesses z where z.id = v_business_id;
    if exists (select 1 from public.business_travel_zones z
               where z.business_id = v_business_id and z.weekday = v_weekday)
      and not exists (select 1 from public.business_travel_zones z
                      where z.business_id = v_business_id and z.weekday = v_weekday
                        and private.postal_code_matches_patterns(v_postal_code, z.postal_codes)) then
      raise exception using errcode = 'P0001', message = 'travel_zone_unavailable_for_day', hint = 'travel';
    end if;
  end if;

  select r.appointment_id into v_appointment_id
  from private.create_public_booking_at(
    pg_catalog.now(), b ->> 'slug', (b ->> 'serviceId')::uuid,
    (b ->> 'startsAt')::timestamptz, b ->> 'firstName', b ->> 'email', b ->> 'lastName',
    b ->> 'phone', (b ->> 'requestId')::uuid, ip,
    array(select pg_catalog.jsonb_array_elements_text(b -> 'optionChoiceIds')::uuid),
    (b ->> 'expectedPriceCents')::integer, (b ->> 'expectedDurationMinutes')::integer,
    b ->> 'quoteRef'
  ) r;

  if v_mobile then
    perform public.attach_appointment_travel_details(
      v_appointment_id, v_travel ->> 'address', v_postal_code, v_travel ->> 'city',
      (v_travel ->> 'lat')::double precision, (v_travel ->> 'lng')::double precision,
      v_travel ->> 'accessNotes'
    );
  end if;
  return v_appointment_id;
end;
$$;
