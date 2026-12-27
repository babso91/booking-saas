-- A customer's right to erasure (point 205), extended to what was added after
-- 20261122100000: home visits, booking requests and their photos, CSV imports,
-- gift cards and waitlist requests under a former address. Same rules: this business only, anonymised rather than
-- deleted, appointments and amounts kept.
--
-- Photo files live in Storage, which SQL cannot delete: their rows expire
-- now, and purgeExpiredBookingPhotos removes the files, then the rows.
-- A row tied to a customer follows that customer only. An address decides just
-- for untied rows, and never one another customer has used since.
-- A gift card's buyer is only a typed name, tied to no customer: kept.

-- Her current address, and the former ones no other customer of the business
-- has used. The current one counts even if another customer had it before:
-- approvals, emails and the waitlist already treat its holder as the customer.
create function private.privacy_own_addresses(p_business_id uuid, p_client_id uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(pg_catalog.array_agg(known.address), '{}')
  from pg_catalog.unnest(
    private.privacy_client_addresses(p_business_id, p_client_id)
  ) known(address)
  where exists (
      select 1 from public.clients c
      where c.id = p_client_id
        and private.canonical_email(c.email::text) = known.address
    )
    or not (
      exists (
        select 1 from public.clients c
        where c.business_id = p_business_id
          and c.id <> p_client_id
          and private.canonical_email(c.email::text) = known.address
      )
      or exists (
        select 1 from public.appointments a
        where a.business_id = p_business_id
          and a.client_id <> p_client_id
          and private.canonical_email(a.client_email_snapshot::text) = known.address
      )
    );
$$;
revoke all on function private.privacy_own_addresses(uuid, uuid) from public, anon, authenticated;

create function private.erase_client_later_data(
  p_business_id uuid,
  p_client_id uuid,
  p_addresses text[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_requests uuid[];
begin
  -- Home visits: where she lives and how to get in. The travel fee stays.
  update public.appointments a
  set service_address = null,
      service_postal_code = null,
      service_city = null,
      service_lat = null,
      service_lng = null,
      access_notes = null
  where a.business_id = p_business_id
    and a.client_id = p_client_id
    and pg_catalog.num_nonnulls(
      a.service_address, a.service_postal_code, a.service_city,
      a.service_lat, a.service_lng, a.access_notes
    ) > 0;

  -- Her booking requests: those that became her appointments, and those that
  -- became none, sent from her addresses. One still waiting is closed.
  select pg_catalog.array_agg(r.id) into v_requests
  from public.booking_requests r
  where r.business_id = p_business_id
    and (
      (r.appointment_id is null
        and private.canonical_email(r.client_email) = any (p_addresses))
      or exists (
        select 1 from public.appointments a
        where a.id = r.appointment_id
          and a.business_id = p_business_id
          and a.client_id = p_client_id
      )
    );
  update public.booking_requests r
  set client_first_name = 'Cliente effacée',
      client_last_name = null,
      client_email = 'adresse-effacee',
      client_phone = null,
      project_brief = null,
      pro_response_note = null,
      decline_reason = null,
      status = case when r.status = 'pending' then 'expired' else r.status end,
      updated_at = pg_catalog.now()
  where r.id = any (v_requests);
  -- A minute ago: the app hides them by its own clock.
  update public.booking_request_photos p
  set expires_at = pg_catalog.now() - interval '1 minute'
  where p.booking_request_id = any (v_requests)
    and p.expires_at > pg_catalog.now();

  -- The file she was imported from. A row not imported yet no longer can be.
  update public.crm_import_rows i
  set first_name = null,
      last_name = null,
      email = null,
      phone = null,
      tags = null,
      display_name = 'Cliente effacée',
      row_digest = 'effacee-' || i.row_number,
      state = case when i.imported_client_id is null and i.state = 'create' then 'invalid' else i.state end,
      reason = case when i.imported_client_id is null and i.state = 'create' then 'missing_contact' else i.reason end
  where i.business_id = p_business_id
    and (
      i.imported_client_id = p_client_id
      or (i.imported_client_id is null
        and private.canonical_email(i.email) = any (p_addresses))
    );

  -- Gift cards offered to her: the code and the amount stay valid.
  update public.gift_cards g
  set recipient_name = 'Cliente effacée',
      recipient_email = null,
      personal_message = null
  where g.business_id = p_business_id
    and private.canonical_email(g.recipient_email) = any (p_addresses);

  -- Waitlist requests under a former address (the erasure clears the current).
  delete from private.waitlist_requests w
  where w.business_id = p_business_id
    and private.canonical_email(w.email::text) = any (p_addresses);

  -- The first name copied in the emails already handled.
  update public.email_events e
  set payload = e.payload || pg_catalog.jsonb_build_object('client_first_name', 'Cliente effacée')
  where e.business_id = p_business_id
    and e.client_id = p_client_id
    and e.payload ? 'client_first_name';
end;
$$;
revoke all on function private.erase_client_later_data(uuid, uuid, text[]) from public, anon, authenticated;

-- As in 20261122220000, plus erase_client_later_data. The schedule lock comes
-- first, as in approve_booking_request: the other order could deadlock.
create or replace function public.privacy_erase_client(
  p_business_id uuid,
  p_client_id uuid,
  p_expected_version integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_addresses text[];
  v_result jsonb;
begin
  if p_business_id is null or not public.is_business_member(p_business_id) then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  perform private.lock_business_schedule(p_business_id);
  -- Her record locked as the erasure does, then her addresses read before the
  -- erasure clears them.
  perform 1 from public.clients c
  where c.id = p_client_id and c.business_id = p_business_id
  for update;
  v_addresses := private.privacy_own_addresses(p_business_id, p_client_id);

  v_result := private.privacy_erase_client_base(p_business_id, p_client_id, p_expected_version);

  if (v_result ->> 'erased')::boolean then
    perform private.erase_client_later_data(p_business_id, p_client_id, v_addresses);
    delete from private.business_reviews r
    using private.client_hub_accounts acc
    where r.business_id = p_business_id
      and r.account_id = acc.id
      and acc.email::text = any (v_addresses);
  end if;
  return v_result;
end;
$$;

-- Customers erased before this migration: what is still tied to their record
-- (their addresses are gone, so nothing can be matched by address).
-- Definitive: count the rows and have the founder approve before applying.
do $$
declare
  v_client record;
begin
  for v_client in
    select c.id, c.business_id from public.clients c where c.erased_at is not null
  loop
    perform private.erase_client_later_data(v_client.business_id, v_client.id, '{}');
  end loop;
end;
$$;
