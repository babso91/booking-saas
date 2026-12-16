-- Group & bespoke quotes (docs/GROUP_QUOTES_CONTRACT.md).
--
-- Quotes live server-side in `private.group_quotes`, addressed publicly by an
-- opaque 32-byte random token whose SHA-256 hex digest is stored in
-- `token_hash`. No client name, location, or pricing ever appears in a URL.
--
-- Lifecycle:
--   sent     -> accepted (client clicks "Accepter ce devis" before expires_at)
--   sent     -> revoked  (professional withdraws the quote)
--   sent     -> expired  (computed when expires_at <= now())
--
-- Grants:
--   - Professional RPCs (`create_group_quote`, `list_group_quotes`,
--     `revoke_group_quote`): `authenticated` only, guarded by
--     owner/admin membership via `private.assert_group_quotes_access`.
--   - Public RPCs (`get_public_group_quote`, `accept_group_quote`):
--     `service_role` only, called exclusively from Next.js server routes/pages.
--     Zero new functions are exposed to `anon`.

create table private.group_quotes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'sent' check (status in ('sent', 'accepted', 'revoked')),
  title text not null check (pg_catalog.char_length(title) between 1 and 120),
  client_name text not null default '' check (pg_catalog.char_length(client_name) <= 80),
  event_date text not null default '' check (pg_catalog.char_length(event_date) <= 40),
  location_note text not null default '' check (pg_catalog.char_length(location_note) <= 160),
  lines jsonb not null,
  discount_percent integer not null default 0 check (discount_percent between 0 and 90),
  deposit_mode text not null default 'none' check (deposit_mode in ('none', 'deposit', 'arrhes')),
  deposit_percent integer not null default 0 check (deposit_percent between 0 and 100),
  subtotal_cents integer not null check (subtotal_cents >= 0),
  discount_cents integer not null check (discount_cents >= 0),
  total_cents integer not null check (total_cents >= 0),
  deposit_cents integer not null check (deposit_cents >= 0),
  total_duration_minutes integer not null check (total_duration_minutes >= 0),
  currency text not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  notes text not null default '' check (pg_catalog.char_length(notes) <= 500),
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_by uuid,
  request_id uuid not null,
  unique (business_id, request_id)
);

create index group_quotes_business_issued_idx
  on private.group_quotes (business_id, issued_at desc);

create table private.group_quote_accept_log (
  id bigint generated always as identity primary key,
  network_key text not null,
  created_at timestamptz not null default now()
);

create index group_quote_accept_log_network_idx
  on private.group_quote_accept_log (network_key, created_at desc);

revoke all on private.group_quotes, private.group_quote_accept_log
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Helpers

create function private.assert_group_quotes_access(p_business_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception using errcode = '42501', message = 'unauthenticated';
  end if;
  if p_business_id is null or not public.is_business_member(p_business_id) then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  if not public.has_business_role(
    p_business_id,
    array['owner', 'admin']::public.business_member_role[]
  ) then
    raise exception using errcode = 'P0001', message = 'permission_denied';
  end if;
end;
$$;

revoke all on function private.assert_group_quotes_access(uuid) from public;

create function private.group_quote_effective_status(
  p_quote private.group_quotes,
  p_now timestamptz
)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_quote.status = 'sent' and p_quote.expires_at <= p_now then 'expired'
    else p_quote.status
  end;
$$;

revoke all on function private.group_quote_effective_status(private.group_quotes, timestamptz) from public;

create function private.group_quote_dto(
  p_quote private.group_quotes,
  p_business_name text,
  p_business_slug text
)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'id', p_quote.id,
    'businessName', p_business_name,
    'businessSlug', p_business_slug,
    'status', private.group_quote_effective_status(p_quote, pg_catalog.now()),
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
      'validDays', greatest(1, least(60, ceil(extract(epoch from (p_quote.expires_at - p_quote.issued_at)) / 86400.0)::integer)),
      'currency', p_quote.currency,
      'notes', p_quote.notes
    ),
    'totals', pg_catalog.jsonb_build_object(
      'subtotalCents', p_quote.subtotal_cents,
      'discountCents', p_quote.discount_cents,
      'totalCents', p_quote.total_cents,
      'depositCents', p_quote.deposit_cents,
      'remainingCents', greatest(0, p_quote.total_cents - p_quote.deposit_cents),
      'totalDurationMinutes', p_quote.total_duration_minutes
    )
  );
$$;

revoke all on function private.group_quote_dto(private.group_quotes, text, text) from public;

-- ---------------------------------------------------------------------------
-- Professional RPCs (authenticated)

create function public.create_group_quote(
  p_business_id uuid,
  p_request_id uuid,
  p_token_hash text,
  p_draft jsonb
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.now();
  v_business record;
  v_existing private.group_quotes;
  v_created private.group_quotes;
  v_title text;
  v_client_name text;
  v_event_date text;
  v_location_note text;
  v_notes text;
  v_currency text;
  v_discount_percent integer;
  v_deposit_mode text;
  v_deposit_percent integer;
  v_valid_days integer;
  v_lines jsonb;
  v_clean_lines jsonb := '[]'::jsonb;
  v_line jsonb;
  v_line_id text;
  v_line_label text;
  v_line_service_id uuid;
  v_line_qty integer;
  v_line_price integer;
  v_line_duration integer;
  v_line_note text;
  v_subtotal_cents integer := 0;
  v_discount_cents integer := 0;
  v_total_cents integer := 0;
  v_deposit_cents integer := 0;
  v_total_duration integer := 0;
begin
  perform private.assert_group_quotes_access(p_business_id);

  if p_request_id is null then
    raise exception using errcode = '22023', message = 'invalid_input', hint = 'requestId';
  end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'invalid_input', hint = 'tokenHash';
  end if;
  if p_draft is null or pg_catalog.jsonb_typeof(p_draft) <> 'object' then
    raise exception using errcode = '22023', message = 'invalid_input', hint = 'draft';
  end if;

  select b.name, b.slug into v_business
  from public.businesses b
  where b.id = p_business_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'business_not_found';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_business_id::text || '/quote/' || p_request_id::text, 0)
  );

  select * into v_existing
  from private.group_quotes q
  where q.business_id = p_business_id and q.request_id = p_request_id
  for update;
  if found then
    if v_existing.status = 'sent' and v_existing.token_hash <> p_token_hash then
      update private.group_quotes
      set token_hash = p_token_hash
      where id = v_existing.id
      returning * into v_existing;
    end if;
    return private.group_quote_dto(v_existing, v_business.name, v_business.slug);
  end if;

  if (select count(*) from private.group_quotes q where q.business_id = p_business_id) >= 500 then
    raise exception using errcode = 'P0001', message = 'quota_exceeded';
  end if;

  v_title := pg_catalog.btrim(coalesce(p_draft ->> 'title', ''));
  v_client_name := pg_catalog.btrim(coalesce(p_draft ->> 'clientName', ''));
  v_event_date := pg_catalog.btrim(coalesce(p_draft ->> 'eventDate', ''));
  v_location_note := pg_catalog.btrim(coalesce(p_draft ->> 'locationNote', ''));
  v_notes := pg_catalog.btrim(coalesce(p_draft ->> 'notes', ''));
  v_currency := coalesce(nullif(pg_catalog.btrim(p_draft ->> 'currency'), ''), 'EUR');
  v_deposit_mode := coalesce(p_draft ->> 'depositMode', 'none');
  v_lines := p_draft -> 'lines';

  if pg_catalog.char_length(v_title) not between 1 and 120
     or pg_catalog.char_length(v_client_name) > 80
     or pg_catalog.char_length(v_event_date) > 40
     or pg_catalog.char_length(v_location_note) > 160
     or pg_catalog.char_length(v_notes) > 500
     or v_currency !~ '^[A-Z]{3}$'
     or v_deposit_mode not in ('none', 'deposit', 'arrhes')
     or pg_catalog.jsonb_typeof(v_lines) is distinct from 'array'
     or pg_catalog.jsonb_array_length(v_lines) not between 1 and 30 then
    raise exception using errcode = '22023', message = 'invalid_input', hint = 'draft';
  end if;

  begin
    v_discount_percent := coalesce((p_draft ->> 'discountPercent')::integer, 0);
    v_deposit_percent := coalesce((p_draft ->> 'depositPercent')::integer, 0);
    v_valid_days := coalesce((p_draft ->> 'validDays')::integer, 14);
  exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception using errcode = '22023', message = 'invalid_input', hint = 'draft';
  end;

  if v_discount_percent not between 0 and 90
     or v_deposit_percent not between 0 and 100
     or v_valid_days not between 1 and 60 then
    raise exception using errcode = '22023', message = 'invalid_input', hint = 'draft';
  end if;

  if v_deposit_mode = 'none' then
    v_deposit_percent := 0;
  elsif v_deposit_percent < 5 then
    v_deposit_percent := 5;
  end if;

  for v_line in select value from pg_catalog.jsonb_array_elements(v_lines) loop
    if pg_catalog.jsonb_typeof(v_line) is distinct from 'object' then
      raise exception using errcode = '22023', message = 'invalid_input', hint = 'lines';
    end if;

    v_line_id := pg_catalog.btrim(coalesce(v_line ->> 'id', ''));
    v_line_label := pg_catalog.btrim(coalesce(v_line ->> 'label', ''));
    v_line_note := nullif(pg_catalog.btrim(coalesce(v_line ->> 'note', '')), '');

    if pg_catalog.char_length(v_line_id) not between 1 and 40
       or pg_catalog.char_length(v_line_label) not between 1 and 120
       or (v_line_note is not null and pg_catalog.char_length(v_line_note) > 200) then
      raise exception using errcode = '22023', message = 'invalid_input', hint = 'lines';
    end if;

    v_line_service_id := null;
    if (v_line ->> 'serviceId') is not null and pg_catalog.btrim(v_line ->> 'serviceId') <> '' then
      begin
        v_line_service_id := (v_line ->> 'serviceId')::uuid;
      exception when invalid_text_representation then
        raise exception using errcode = '22023', message = 'invalid_input', hint = 'serviceId';
      end;
      if not exists (
        select 1 from public.services s
        where s.id = v_line_service_id and s.business_id = p_business_id
      ) then
        raise exception using errcode = 'P0002', message = 'service_not_found', hint = 'serviceId';
      end if;
    end if;

    begin
      v_line_qty := (v_line ->> 'quantity')::integer;
      v_line_price := (v_line ->> 'unitPriceCents')::integer;
      v_line_duration := (v_line ->> 'unitDurationMinutes')::integer;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception using errcode = '22023', message = 'invalid_input', hint = 'lines';
    end;

    if v_line_qty not between 1 and 50
       or v_line_price not between 0 and 10000000
       or v_line_duration not between 0 and 1440 then
      raise exception using errcode = '22023', message = 'invalid_input', hint = 'lines';
    end if;

    v_subtotal_cents := v_subtotal_cents + (v_line_qty * v_line_price);
    v_total_duration := v_total_duration + (v_line_qty * v_line_duration);

    v_clean_lines := v_clean_lines || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'id', v_line_id,
        'label', v_line_label,
        'quantity', v_line_qty,
        'unitPriceCents', v_line_price,
        'unitDurationMinutes', v_line_duration
      )
      || case when v_line_service_id is not null
           then pg_catalog.jsonb_build_object('serviceId', v_line_service_id)
           else '{}'::jsonb end
      || case when v_line_note is not null
           then pg_catalog.jsonb_build_object('note', v_line_note)
           else '{}'::jsonb end
    );
  end loop;

  v_discount_cents := floor((v_subtotal_cents::numeric * v_discount_percent) / 100.0)::integer;
  v_total_cents := greatest(0, v_subtotal_cents - v_discount_cents);
  v_deposit_cents := case
    when v_deposit_mode = 'none' then 0
    else floor((v_total_cents::numeric * v_deposit_percent) / 100.0)::integer
  end;

  insert into private.group_quotes (
    business_id, token_hash, title, client_name, event_date, location_note,
    lines, discount_percent, deposit_mode, deposit_percent,
    subtotal_cents, discount_cents, total_cents, deposit_cents,
    total_duration_minutes, currency, notes, issued_at, expires_at,
    created_by, request_id
  ) values (
    p_business_id, p_token_hash, v_title, v_client_name, v_event_date, v_location_note,
    v_clean_lines, v_discount_percent, v_deposit_mode, v_deposit_percent,
    v_subtotal_cents, v_discount_cents, v_total_cents, v_deposit_cents,
    v_total_duration, v_currency, v_notes, v_now,
    v_now + pg_catalog.make_interval(days => v_valid_days),
    (select auth.uid()), p_request_id
  )
  returning * into v_created;

  return private.group_quote_dto(v_created, v_business.name, v_business.slug);
end;
$$;

create function public.list_group_quotes(p_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_business record;
begin
  perform private.assert_group_quotes_access(p_business_id);

  select b.name, b.slug into v_business
  from public.businesses b
  where b.id = p_business_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'business_not_found';
  end if;

  return coalesce((
    select pg_catalog.jsonb_agg(
      private.group_quote_dto(q, v_business.name, v_business.slug)
      order by q.issued_at desc
    )
    from (
      select * from private.group_quotes
      where business_id = p_business_id
      order by issued_at desc
      limit 50
    ) q
  ), '[]'::jsonb);
end;
$$;

create function public.revoke_group_quote(
  p_business_id uuid,
  p_quote_id uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_business record;
  v_quote private.group_quotes;
begin
  perform private.assert_group_quotes_access(p_business_id);

  if p_quote_id is null then
    raise exception using errcode = '22023', message = 'invalid_input', hint = 'quoteId';
  end if;

  select b.name, b.slug into v_business
  from public.businesses b
  where b.id = p_business_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'business_not_found';
  end if;

  select * into v_quote
  from private.group_quotes q
  where q.id = p_quote_id and q.business_id = p_business_id
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'not_found';
  end if;

  if v_quote.status = 'accepted' then
    raise exception using errcode = 'P0001', message = 'invalid_status_transition';
  end if;

  if v_quote.status <> 'revoked' then
    update private.group_quotes
    set status = 'revoked', revoked_at = pg_catalog.now()
    where id = v_quote.id
    returning * into v_quote;
  end if;

  return private.group_quote_dto(v_quote, v_business.name, v_business.slug);
end;
$$;

-- ---------------------------------------------------------------------------
-- Public RPCs (service_role only — zero anon exposure)

create function public.get_public_group_quote(p_token_hash text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_quote private.group_quotes;
  v_business record;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = 'P0002', message = 'not_found';
  end if;

  select * into v_quote
  from private.group_quotes q
  where q.token_hash = p_token_hash;
  if not found then
    raise exception using errcode = 'P0002', message = 'not_found';
  end if;

  select b.name, b.slug into v_business
  from public.businesses b
  where b.id = v_quote.business_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'not_found';
  end if;

  return private.group_quote_dto(v_quote, v_business.name, v_business.slug);
end;
$$;

create function public.accept_group_quote(
  p_token_hash text,
  p_client_ip text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.now();
  v_network text;
  v_quote private.group_quotes;
  v_business record;
begin
  v_network := private.client_hub_network_key(p_client_ip);
  if (select count(*) from private.group_quote_accept_log l
      where l.network_key = v_network and l.created_at > v_now - interval '1 hour') >= 20 then
    raise exception using errcode = 'P0001', message = 'rate_limited';
  end if;
  insert into private.group_quote_accept_log (network_key) values (v_network);
  delete from private.group_quote_accept_log l where l.created_at < v_now - interval '1 day';

  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = 'P0002', message = 'not_found';
  end if;

  select * into v_quote
  from private.group_quotes q
  where q.token_hash = p_token_hash
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'not_found';
  end if;

  select b.name, b.slug into v_business
  from public.businesses b
  where b.id = v_quote.business_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'not_found';
  end if;

  if v_quote.status = 'accepted' then
    return private.group_quote_dto(v_quote, v_business.name, v_business.slug);
  end if;

  if v_quote.status = 'revoked' then
    raise exception using errcode = 'P0001', message = 'invalid_status_transition';
  end if;

  if v_quote.expires_at <= v_now then
    raise exception using errcode = 'P0001', message = 'quote_expired';
  end if;

  update private.group_quotes
  set status = 'accepted', accepted_at = v_now
  where id = v_quote.id
  returning * into v_quote;

  return private.group_quote_dto(v_quote, v_business.name, v_business.slug);
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants

revoke all on function public.create_group_quote(uuid, uuid, text, jsonb) from public;
revoke all on function public.list_group_quotes(uuid) from public;
revoke all on function public.revoke_group_quote(uuid, uuid) from public;
revoke all on function public.get_public_group_quote(text) from public;
revoke all on function public.accept_group_quote(text, text) from public;

grant execute on function public.create_group_quote(uuid, uuid, text, jsonb) to authenticated;
grant execute on function public.list_group_quotes(uuid) to authenticated;
grant execute on function public.revoke_group_quote(uuid, uuid) to authenticated;
grant execute on function public.get_public_group_quote(text) to service_role;
grant execute on function public.accept_group_quote(text, text) to service_role;
