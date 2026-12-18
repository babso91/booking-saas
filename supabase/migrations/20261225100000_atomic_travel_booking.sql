-- Home visits (#186, #218): the client's address, access notes and travel fee
-- snapshot are written in the same transaction as the public booking.
--
-- Before: the route called create_public_booking, then
-- attach_appointment_travel_details in a second call. If the second call
-- failed, the appointment existed without an address and the client had an
-- error. public.create_public_booking_with_travel does both, so a failure of
-- either leaves nothing behind (the request id is not spent either).
--
-- For a mobile service of a pro whose travel mode is on, an address is
-- required: travel_address_required (hint travel). For any other service the
-- travel arguments are ignored, so a stray address never lands on an
-- in-studio appointment. A retry (same request id) adds the address if it is
-- missing, and never overwrites one.
--
-- public.create_public_booking is unchanged (callers keep working until the
-- app switches to this function).

create function public.create_public_booking_with_travel(
  p_slug text,
  p_service_id uuid,
  p_starts_at timestamptz,
  p_first_name text,
  p_email text,
  p_request_id uuid,
  p_client_ip inet,
  p_last_name text default null,
  p_phone text default null,
  p_option_choice_ids uuid[] default null,
  p_expected_price_cents integer default null,
  p_expected_duration_minutes integer default null,
  p_quote_ref text default null,
  p_service_address text default null,
  p_service_postal_code text default null,
  p_service_city text default null,
  p_service_lat double precision default null,
  p_service_lng double precision default null,
  p_access_notes text default null
)
returns table (
  appointment_id uuid,
  starts_at timestamptz,
  ends_at timestamptz,
  timezone text,
  service_name text,
  duration_minutes integer,
  price_cents integer,
  currency text,
  business_name text,
  status text,
  replayed boolean,
  options jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_variable
declare
  v_mobile boolean;
begin
  select exists (
    select 1
    from public.services s
    join public.business_travel_settings t on t.business_id = s.business_id
    where s.id = p_service_id
      and s.business_id = private.business_id_by_slug(p_slug)
      and s.is_mobile
      and t.enabled
  )
    into v_mobile;

  if v_mobile and pg_catalog.btrim(coalesce(p_service_address, '')) = '' then
    raise exception using errcode = '22023', message = 'travel_address_required', hint = 'travel';
  end if;

  select *
    into appointment_id, starts_at, ends_at, timezone, service_name, duration_minutes,
         price_cents, currency, business_name, status, replayed, options
  from public.create_public_booking(
    p_slug, p_service_id, p_starts_at, p_first_name, p_email, p_request_id, p_client_ip,
    p_last_name, p_phone, p_option_choice_ids, p_expected_price_cents,
    p_expected_duration_minutes, p_quote_ref
  );

  if v_mobile and (
    not replayed
    or exists (
      select 1 from public.appointments a
      where a.id = appointment_id and a.service_address is null
    )
  ) then
    begin
      perform public.attach_appointment_travel_details(
        appointment_id, p_service_address, p_service_postal_code, p_service_city,
        p_service_lat, p_service_lng, p_access_notes
      );
    exception when sqlstate '22023' or sqlstate 'P0001' then
      -- Same error, pointed at the address step (attach raises it without a hint).
      if sqlerrm in ('invalid_service_address', 'invalid_service_postal_code', 'travel_zone_unavailable_for_day') then
        raise exception using errcode = sqlstate, message = sqlerrm, hint = 'travel';
      end if;
      raise;
    end;
  end if;

  return next;
end;
$$;

revoke all on function public.create_public_booking_with_travel(
  text, uuid, timestamptz, text, text, uuid, inet, text, text, uuid[], integer, integer, text,
  text, text, text, double precision, double precision, text
) from public, anon, authenticated;
grant execute on function public.create_public_booking_with_travel(
  text, uuid, timestamptz, text, text, uuid, inet, text, text, uuid[], integer, integer, text,
  text, text, text, double precision, double precision, text
) to service_role;
