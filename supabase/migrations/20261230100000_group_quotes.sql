-- Quotes for bespoke work (docs/GROUP_QUOTES_CONTRACT.md, #210): the
-- professional writes one, her customer opens it by an opaque link (only its
-- SHA-256 is kept) and accepts it. Totals are computed here, never received.
-- « expired » is derived, not stored. Boss decisions (2026-12-23): she gets an
-- email when a quote is accepted; expired or withdrawn quotes go after 12
-- months, accepted ones stay.

create table private.group_quotes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  client_id uuid,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'sent' check (status in ('sent', 'accepted', 'revoked')),
  title text not null check (pg_catalog.char_length(title) between 1 and 120),
  client_name text not null default '' check (pg_catalog.char_length(client_name) <= 80),
  event_date text not null default '' check (pg_catalog.char_length(event_date) <= 40),
  location_note text not null default '' check (pg_catalog.char_length(location_note) <= 160),
  lines jsonb not null check (pg_catalog.jsonb_typeof(lines) = 'array'),
  discount_percent integer not null check (discount_percent between 0 and 90),
  deposit_mode text not null check (deposit_mode in ('none', 'deposit', 'arrhes')),
  deposit_percent integer not null check (deposit_percent between 0 and 100),
  subtotal_cents bigint not null check (subtotal_cents between 0 and 100000000),
  discount_cents bigint not null check (discount_cents between 0 and subtotal_cents),
  total_cents bigint not null check (total_cents = subtotal_cents - discount_cents),
  deposit_cents bigint not null check (deposit_cents between 0 and total_cents),
  total_duration_minutes bigint not null check (total_duration_minutes between 0 and 2160000),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  notes text not null default '' check (pg_catalog.char_length(notes) <= 500),
  valid_days integer not null check (valid_days between 1 and 60),
  issued_at timestamptz not null default pg_catalog.now(),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  erased_at timestamptz,
  created_by uuid,
  request_id uuid not null,
  -- The email to the professional: one sender at a time, then settled.
  notify_claimed_at timestamptz,
  notified_at timestamptz,
  unique (business_id, request_id),
  foreign key (client_id, business_id)
    references public.clients (id, business_id) on delete cascade,
  check ((status = 'accepted') = (accepted_at is not null)),
  check ((status = 'revoked') = (revoked_at is not null))
);
create index group_quotes_business_issued_idx on private.group_quotes (business_id, issued_at desc);
create index group_quotes_client_idx on private.group_quotes (client_id, business_id)
  where client_id is not null;
create index group_quotes_purge_idx on private.group_quotes (coalesce(revoked_at, expires_at))
  where status <> 'accepted';
create index group_quotes_notify_idx on private.group_quotes (accepted_at)
  where status = 'accepted' and notified_at is null;

create table private.group_quote_accept_log (
  id bigint generated always as identity primary key,
  network_key text not null,
  outcome text not null
    check (outcome in ('accepted', 'not_found', 'quote_expired', 'invalid_status_transition')),
  created_at timestamptz not null default pg_catalog.now()
);
create index group_quote_accept_log_network_idx
  on private.group_quote_accept_log (network_key, created_at desc);
create index group_quote_accept_log_created_idx on private.group_quote_accept_log (created_at);

alter table private.group_quotes enable row level security;
alter table private.group_quote_accept_log enable row level security;
revoke all on private.group_quotes, private.group_quote_accept_log
  from public, anon, authenticated;

create function private.assert_group_quotes_access(p_business_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_business_id is null or not public.is_business_member(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$$;

-- An integer of the draft: absent, null, text or decimal is refused.
create function private.group_quote_int(
  p_object jsonb, p_key text, p_min bigint, p_max bigint, p_hint text
)
returns bigint
language plpgsql
immutable
set search_path = ''
as $$
declare
  v numeric;
begin
  if pg_catalog.jsonb_typeof(p_object -> p_key) is distinct from 'number' then
    raise exception using errcode = '22023', message = 'invalid_input', hint = p_hint;
  end if;
  v := (p_object ->> p_key)::numeric;
  if v <> pg_catalog.trunc(v) or v not between p_min and p_max then
    raise exception using errcode = '22023', message = 'invalid_input', hint = p_hint;
  end if;
  return v::bigint;
end;
$$;

-- A text of the draft, trimmed: absent or null is empty.
create function private.group_quote_text(
  p_object jsonb, p_key text, p_min integer, p_max integer, p_hint text
)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := pg_catalog.btrim(coalesce(p_object ->> p_key, ''));
begin
  if coalesce(pg_catalog.jsonb_typeof(p_object -> p_key), 'null') not in ('string', 'null')
    or pg_catalog.char_length(v) not between p_min and p_max then
    raise exception using errcode = '22023', message = 'invalid_input', hint = p_hint;
  end if;
  return v;
end;
$$;

create function private.group_quote_dto(p_quote private.group_quotes)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'id', p_quote.id,
    'businessName', b.name,
    'businessSlug', b.slug,
    'status', case when p_quote.status = 'sent' and p_quote.expires_at <= pg_catalog.now()
      then 'expired' else p_quote.status end,
    'issuedAt', p_quote.issued_at,
    'expiresAt', p_quote.expires_at,
    'acceptedAt', p_quote.accepted_at,
    'revokedAt', p_quote.revoked_at,
    'draft', pg_catalog.jsonb_build_object(
      'title', p_quote.title,
      'clientName', p_quote.client_name,
      'eventDate', p_quote.event_date,
      'locationNote', p_quote.location_note,
      'lines', p_quote.lines,
      'discountPercent', p_quote.discount_percent,
      'depositMode', p_quote.deposit_mode,
      'depositPercent', p_quote.deposit_percent,
      'validDays', p_quote.valid_days,
      'currency', p_quote.currency,
      'notes', p_quote.notes
    ) || case when p_quote.client_id is null then '{}'::jsonb
         else pg_catalog.jsonb_build_object('clientId', p_quote.client_id) end,
    'totals', pg_catalog.jsonb_build_object(
      'totalDurationMinutes', p_quote.total_duration_minutes,
      'subtotalCents', p_quote.subtotal_cents,
      'discountCents', p_quote.discount_cents,
      'totalCents', p_quote.total_cents,
      'depositCents', p_quote.deposit_cents,
      'remainingCents', p_quote.total_cents - p_quote.deposit_cents
    )
  )
  from public.businesses b where b.id = p_quote.business_id;
$$;

create function public.create_group_quote(
  p_business_id uuid, p_request_id uuid, p_token_hash text, p_draft jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote private.group_quotes;
  v_line jsonb;
  v_lines jsonb := '[]'::jsonb;
  v_service text;
  v_note text;
  v_qty bigint;
  v_price bigint;
  v_minutes bigint;
  v_subtotal bigint := 0;
  v_duration bigint := 0;
  v_discount_percent bigint;
  v_discount bigint;
  v_mode text;
  v_deposit_percent bigint := 0;
  v_days bigint;
  v_client text;
  v_client_id uuid;
  v_erased_at timestamptz;
  v_currency text;
  c_uuid constant text := '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$';
begin
  perform private.assert_group_quotes_access(p_business_id);
  if p_request_id is null or coalesce(p_token_hash !~ '^[0-9a-f]{64}$', true)
    or pg_catalog.jsonb_typeof(p_draft) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'invalid_input';
  end if;

  -- One creation at a time per business: the replay and the ceiling.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('group_quotes:' || p_business_id::text, 0)
  );
  select * into v_quote from private.group_quotes q
  where q.business_id = p_business_id and q.request_id = p_request_id
  for update;
  if found then
    -- Her first answer was lost, and its link with it (never stored): the
    -- link of this answer becomes the one that works.
    if v_quote.status = 'sent' then
      update private.group_quotes q set token_hash = p_token_hash
      where q.id = v_quote.id returning * into v_quote;
    end if;
    return private.group_quote_dto(v_quote);
  end if;
  if (select pg_catalog.count(*) from private.group_quotes q
      where q.business_id = p_business_id) >= 500 then
    raise exception using errcode = 'P0001', message = 'quota_exceeded';
  end if;

  v_client := private.group_quote_text(p_draft, 'clientId', 0, 36, 'clientId');
  if v_client <> '' then
    if v_client !~ c_uuid then
      raise exception using errcode = '22023', message = 'invalid_input', hint = 'clientId';
    end if;
    -- Held until the end: an erasure waits, then clears this quote too.
    select c.id, c.erased_at into v_client_id, v_erased_at from public.clients c
    where c.id = v_client::uuid and c.business_id = p_business_id
    for share;
    if not found then
      raise exception using errcode = 'P0002', message = 'client_not_found';
    end if;
    if v_erased_at is not null then
      raise exception using errcode = 'P0001', message = 'client_erased';
    end if;
  end if;

  if pg_catalog.jsonb_typeof(p_draft -> 'lines') is distinct from 'array' then
    raise exception using errcode = '22023', message = 'invalid_input', hint = 'lines';
  end if;
  if pg_catalog.jsonb_array_length(p_draft -> 'lines') not between 1 and 30 then
    raise exception using errcode = '22023', message = 'invalid_input', hint = 'lines';
  end if;
  for v_line in select l.value from pg_catalog.jsonb_array_elements(p_draft -> 'lines')
    with ordinality l order by l.ordinality
  loop
    if pg_catalog.jsonb_typeof(v_line) <> 'object' then
      raise exception using errcode = '22023', message = 'invalid_input', hint = 'lines';
    end if;
    v_qty := private.group_quote_int(v_line, 'quantity', 1, 50, 'lines');
    v_price := private.group_quote_int(v_line, 'unitPriceCents', 0, 10000000, 'lines');
    v_minutes := private.group_quote_int(v_line, 'unitDurationMinutes', 0, 1440, 'lines');
    v_service := private.group_quote_text(v_line, 'serviceId', 0, 36, 'lines');
    if v_service <> '' then
      if v_service !~ c_uuid then
        raise exception using errcode = '22023', message = 'invalid_input', hint = 'lines';
      end if;
      if not exists (select 1 from public.services s
                     where s.id = v_service::uuid and s.business_id = p_business_id) then
        raise exception using errcode = 'P0002', message = 'service_not_found';
      end if;
    end if;
    v_note := private.group_quote_text(v_line, 'note', 0, 200, 'lines');
    -- Rebuilt from the known keys only.
    v_lines := v_lines || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'id', private.group_quote_text(v_line, 'id', 1, 40, 'lines'),
        'label', private.group_quote_text(v_line, 'label', 1, 120, 'lines'),
        'quantity', v_qty,
        'unitPriceCents', v_price,
        'unitDurationMinutes', v_minutes
      )
      || case when v_service = '' then '{}'::jsonb
         else pg_catalog.jsonb_build_object('serviceId', v_service) end
      || case when v_note = '' then '{}'::jsonb
         else pg_catalog.jsonb_build_object('note', v_note) end
    );
    v_subtotal := v_subtotal + v_qty * v_price;
    v_duration := v_duration + v_qty * v_minutes;
  end loop;
  if v_subtotal > 100000000 then
    raise exception using errcode = '22023', message = 'price_too_high', hint = 'lines';
  end if;

  v_discount_percent := private.group_quote_int(p_draft, 'discountPercent', 0, 90, 'discountPercent');
  v_discount := v_subtotal * v_discount_percent / 100;
  v_mode := private.group_quote_text(p_draft, 'depositMode', 1, 10, 'depositMode');
  if v_mode not in ('none', 'deposit', 'arrhes') then
    raise exception using errcode = '22023', message = 'invalid_input', hint = 'depositMode';
  end if;
  if v_mode <> 'none' then
    v_deposit_percent := private.group_quote_int(p_draft, 'depositPercent', 5, 100, 'depositPercent');
  end if;
  v_days := private.group_quote_int(p_draft, 'validDays', 1, 60, 'validDays');
  v_currency := private.group_quote_text(p_draft, 'currency', 3, 3, 'currency');
  if v_currency !~ '^[A-Z]{3}$' then
    raise exception using errcode = '22023', message = 'invalid_input', hint = 'currency';
  end if;

  insert into private.group_quotes (
    business_id, client_id, token_hash, title, client_name, event_date, location_note, lines,
    discount_percent, deposit_mode, deposit_percent, subtotal_cents, discount_cents, total_cents,
    deposit_cents, total_duration_minutes, currency, notes, valid_days, expires_at, created_by,
    request_id
  ) values (
    p_business_id, v_client_id, p_token_hash,
    private.group_quote_text(p_draft, 'title', 1, 120, 'title'),
    private.group_quote_text(p_draft, 'clientName', 0, 80, 'clientName'),
    private.group_quote_text(p_draft, 'eventDate', 0, 40, 'eventDate'),
    private.group_quote_text(p_draft, 'locationNote', 0, 160, 'locationNote'),
    v_lines, v_discount_percent, v_mode, v_deposit_percent, v_subtotal, v_discount,
    v_subtotal - v_discount, (v_subtotal - v_discount) * v_deposit_percent / 100, v_duration,
    v_currency, private.group_quote_text(p_draft, 'notes', 0, 500, 'notes'), v_days,
    pg_catalog.now() + pg_catalog.make_interval(hours => 24 * v_days::integer),
    (select auth.uid()), p_request_id
  ) returning * into v_quote;
  return private.group_quote_dto(v_quote);
end;
$$;

create function public.list_group_quotes(p_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_group_quotes_access(p_business_id);
  return coalesce((
    select pg_catalog.jsonb_agg(private.group_quote_dto(q) order by q.issued_at desc, q.id)
    from (select g.* from private.group_quotes g where g.business_id = p_business_id
          order by g.issued_at desc, g.id limit 50) q
  ), '[]'::jsonb);
end;
$$;

create function public.revoke_group_quote(p_business_id uuid, p_quote_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote private.group_quotes;
begin
  perform private.assert_group_quotes_access(p_business_id);
  select * into v_quote from private.group_quotes q
  where q.id = p_quote_id and q.business_id = p_business_id
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'not_found';
  end if;
  if v_quote.status = 'accepted' then
    raise exception using errcode = 'P0001', message = 'invalid_status_transition';
  end if;
  if v_quote.status = 'sent' then
    update private.group_quotes q set status = 'revoked', revoked_at = pg_catalog.now()
    where q.id = p_quote_id returning * into v_quote;
  end if;
  return private.group_quote_dto(v_quote);
end;
$$;

-- What identifies the customer goes; the amounts of an accepted quote stay.
-- A quote still waiting can no longer be accepted.
create function private.erase_group_quotes(p_business_id uuid, p_client_id uuid, p_quote_id uuid)
returns void
language sql
set search_path = ''
as $$
  update private.group_quotes q
  set client_name = '',
      location_note = '',
      notes = '',
      lines = (select pg_catalog.jsonb_agg(l.value - 'note' order by l.ordinality)
               from pg_catalog.jsonb_array_elements(q.lines) with ordinality l),
      erased_at = coalesce(q.erased_at, pg_catalog.now()),
      revoked_at = case when q.status = 'sent' then pg_catalog.now() else q.revoked_at end,
      status = case when q.status = 'sent' then 'revoked' else q.status end
  where q.business_id = p_business_id
    and (q.client_id = p_client_id or q.id = p_quote_id);
$$;

create function public.erase_group_quote_personal_data(p_business_id uuid, p_quote_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote private.group_quotes;
begin
  perform private.assert_group_quotes_access(p_business_id);
  perform private.erase_group_quotes(p_business_id, null, p_quote_id);
  select * into v_quote from private.group_quotes q
  where q.id = p_quote_id and q.business_id = p_business_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'not_found';
  end if;
  return private.group_quote_dto(v_quote);
end;
$$;

-- With her customer record, whoever erases it (privacy_erase_client).
create function private.erase_client_group_quotes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.erase_group_quotes(new.business_id, new.id, null);
  return new;
end;
$$;
create trigger clients_erase_group_quotes
  after update of erased_at on public.clients
  for each row when (old.erased_at is null and new.erased_at is not null)
  execute function private.erase_client_group_quotes();

-- The public page. The customer's internal id is not hers to see.
create function public.get_public_group_quote(p_token_hash text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_quote private.group_quotes;
begin
  select * into v_quote from private.group_quotes q where q.token_hash = p_token_hash;
  if not found then
    raise exception using errcode = 'P0002', message = 'not_found';
  end if;
  return private.group_quote_dto(v_quote) #- '{draft,clientId}';
end;
$$;

-- Refusals are answered, not raised: the attempt must stay in the log.
create function public.accept_group_quote(p_token_hash text, p_client_ip inet)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote private.group_quotes;
  v_network_key text;
  v_outcome text;
begin
  if p_client_ip is not null then
    v_network_key := private.client_hub_network_key(p_client_ip);
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('group_quote_accept:' || v_network_key, 0)
    );
    if (select pg_catalog.count(*) from private.group_quote_accept_log l
        where l.network_key = v_network_key
          and l.created_at > pg_catalog.now() - interval '1 hour') >= 20 then
      raise exception using errcode = 'P0001', message = 'rate_limited';
    end if;
  end if;

  select * into v_quote from private.group_quotes q
  where q.token_hash = p_token_hash
  for update;
  if not found then
    v_outcome := 'not_found';
  elsif v_quote.status = 'revoked' then
    v_outcome := 'invalid_status_transition';
  elsif v_quote.status = 'accepted' then
    v_outcome := 'accepted';
  -- clock_timestamp: it may have expired while this waited for the row.
  elsif v_quote.expires_at <= pg_catalog.clock_timestamp() then
    v_outcome := 'quote_expired';
  else
    v_outcome := 'accepted';
    update private.group_quotes q set status = 'accepted', accepted_at = pg_catalog.now()
    where q.id = v_quote.id returning * into v_quote;
  end if;

  if v_network_key is not null then
    insert into private.group_quote_accept_log (network_key, outcome)
    values (v_network_key, v_outcome);
    delete from private.group_quote_accept_log l
    where l.ctid in (
      select l2.ctid from private.group_quote_accept_log l2
      where l2.created_at < pg_catalog.now() - interval '24 hours' limit 100
    );
  end if;
  if v_outcome <> 'accepted' then
    return pg_catalog.jsonb_build_object('ok', false, 'error', v_outcome);
  end if;
  return pg_catalog.jsonb_build_object(
    'ok', true, 'quote', private.group_quote_dto(v_quote) #- '{draft,clientId}'
  );
end;
$$;

-- The email to the professional, as platform_claim_welcome: claimed before
-- sending (a claim left by a stopped process expires after 15 minutes), then
-- settled. Null: every quote waiting (the clock), 20 at most.
create function public.group_quote_claim_acceptance(p_quote_id uuid)
returns table (
  quote_id uuid, claimed_at timestamptz, email text, business_name text, title text,
  client_name text, total_cents bigint, currency text
)
language sql
security definer
set search_path = ''
as $$
  with due as (
    select q.id from private.group_quotes q
    where q.status = 'accepted' and q.notified_at is null
      and (q.notify_claimed_at is null
           or q.notify_claimed_at <= pg_catalog.now() - interval '15 minutes')
      and (p_quote_id is null or q.id = p_quote_id)
    order by q.accepted_at
    limit 20
    for update skip locked
  ), claimed as (
    update private.group_quotes q set notify_claimed_at = pg_catalog.now()
    from due where q.id = due.id
    returning q.*
  )
  select c.id, c.notify_claimed_at,
    (select u.email::text from public.business_members m
     join auth.users u on u.id = m.user_id
     where m.business_id = c.business_id and m.role = 'owner' and u.email is not null
     order by m.created_at, m.user_id limit 1),
    b.name, c.title, c.client_name, c.total_cents, c.currency
  from claimed c join public.businesses b on b.id = c.business_id;
$$;

create function public.group_quote_settle_acceptance(
  p_quote_id uuid, p_claimed_at timestamptz, p_sent boolean
)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with settled as (
    update private.group_quotes q
    set notified_at = case when p_sent then pg_catalog.now() end,
        notify_claimed_at = null
    where q.id = p_quote_id and q.notified_at is null and q.notify_claimed_at = p_claimed_at
    returning 1
  )
  select exists (select 1 from settled);
$$;

-- Retention, run by the clock: 12 months after a quote expired or was withdrawn.
create function public.group_quotes_purge()
returns integer
language sql
security definer
set search_path = ''
as $$
  with gone as (
    delete from private.group_quotes q
    where q.id in (
      select q2.id from private.group_quotes q2
      where q2.status <> 'accepted'
        and coalesce(q2.revoked_at, q2.expires_at) < pg_catalog.now() - interval '12 months'
      order by coalesce(q2.revoked_at, q2.expires_at)
      limit 500
      for update skip locked
    )
    returning 1
  )
  select pg_catalog.count(*)::integer from gone;
$$;

revoke all on function private.assert_group_quotes_access(uuid) from public, anon, authenticated;
revoke all on function private.group_quote_int(jsonb, text, bigint, bigint, text) from public, anon, authenticated;
revoke all on function private.group_quote_text(jsonb, text, integer, integer, text) from public, anon, authenticated;
revoke all on function private.group_quote_dto(private.group_quotes) from public, anon, authenticated;
revoke all on function private.erase_group_quotes(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function private.erase_client_group_quotes() from public, anon, authenticated;
revoke all on function public.create_group_quote(uuid, uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.list_group_quotes(uuid) from public, anon, authenticated;
revoke all on function public.revoke_group_quote(uuid, uuid) from public, anon, authenticated;
revoke all on function public.erase_group_quote_personal_data(uuid, uuid) from public, anon, authenticated;
revoke all on function public.get_public_group_quote(text) from public, anon, authenticated;
revoke all on function public.accept_group_quote(text, inet) from public, anon, authenticated;
revoke all on function public.group_quote_claim_acceptance(uuid) from public, anon, authenticated;
revoke all on function public.group_quote_settle_acceptance(uuid, timestamptz, boolean) from public, anon, authenticated;
revoke all on function public.group_quotes_purge() from public, anon, authenticated;
grant execute on function public.create_group_quote(uuid, uuid, text, jsonb) to authenticated;
grant execute on function public.list_group_quotes(uuid) to authenticated;
grant execute on function public.revoke_group_quote(uuid, uuid) to authenticated;
grant execute on function public.erase_group_quote_personal_data(uuid, uuid) to authenticated;
grant execute on function public.get_public_group_quote(text) to service_role;
grant execute on function public.accept_group_quote(text, inet) to service_role;
grant execute on function public.group_quote_claim_acceptance(uuid) to service_role;
grant execute on function public.group_quote_settle_acceptance(uuid, timestamptz, boolean) to service_role;
grant execute on function public.group_quotes_purge() to service_role;
