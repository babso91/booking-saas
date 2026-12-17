-- Gift Cards & Google Review J+1 Booster (docs/GIFT_CARDS_GOOGLE_REVIEWS_CONTRACT.md).
--
-- Reserved Gemini migration range: 20261215* - 20261219*.
-- 100% additive tables & SECURITY DEFINER RPCs; zero impact on existing tables.

-- ---------------------------------------------------------------------------
-- 1. Gift Cards & immutable redemption ledger
-- ---------------------------------------------------------------------------

create table if not exists public.gift_cards (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  code text not null check (code ~ '^HIG-[A-Z0-9]{4}-[A-Z0-9]{4}$'),
  initial_amount_cents integer not null check (initial_amount_cents between 500 and 200000),
  remaining_amount_cents integer not null check (
    remaining_amount_cents >= 0 and remaining_amount_cents <= initial_amount_cents
  ),
  currency text not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  buyer_name text not null check (pg_catalog.char_length(pg_catalog.btrim(buyer_name)) between 1 and 120),
  recipient_name text not null check (pg_catalog.char_length(pg_catalog.btrim(recipient_name)) between 1 and 120),
  recipient_email text check (
    recipient_email is null or (
      recipient_email = pg_catalog.lower(pg_catalog.btrim(recipient_email))
      and pg_catalog.char_length(recipient_email) <= 254
    )
  ),
  personal_message text check (personal_message is null or pg_catalog.char_length(personal_message) <= 500),
  status text not null default 'active'
    check (status in ('active', 'depleted', 'voided')),
  expires_at timestamptz not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  unique (business_id, code)
);

create index if not exists gift_cards_business_created_idx
  on public.gift_cards (business_id, created_at desc);

alter table public.gift_cards enable row level security;

revoke all on table public.gift_cards from public, anon, authenticated;
grant select on table public.gift_cards to authenticated;

drop policy if exists gift_cards_member_select on public.gift_cards;
create policy gift_cards_member_select
  on public.gift_cards
  for select
  to authenticated
  using (public.is_business_member(business_id));

create table if not exists public.gift_card_redemptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  gift_card_id uuid not null references public.gift_cards (id) on delete cascade,
  appointment_id uuid references public.appointments (id) on delete set null,
  request_id uuid not null,
  amount_cents integer not null check (amount_cents > 0),
  note text check (note is null or pg_catalog.char_length(note) <= 240),
  redeemed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default pg_catalog.now(),
  unique (business_id, request_id)
);

create index if not exists gift_card_redemptions_card_idx
  on public.gift_card_redemptions (gift_card_id, created_at desc);

alter table public.gift_card_redemptions enable row level security;

revoke all on table public.gift_card_redemptions from public, anon, authenticated;
grant select on table public.gift_card_redemptions to authenticated;

drop policy if exists gift_card_redemptions_member_select on public.gift_card_redemptions;
create policy gift_card_redemptions_member_select
  on public.gift_card_redemptions
  for select
  to authenticated
  using (public.is_business_member(business_id));

-- ---------------------------------------------------------------------------
-- 2. Google Review J+1 settings (1:1 with businesses)
-- ---------------------------------------------------------------------------

create table if not exists public.business_review_settings (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  enabled boolean not null default false,
  google_review_url text check (
    google_review_url is null or (
      google_review_url ~ '^https://'
      and pg_catalog.char_length(google_review_url) <= 500
    )
  ),
  delay_hours integer not null default 24 check (delay_hours between 1 and 168),
  custom_message text check (custom_message is null or pg_catalog.char_length(custom_message) <= 600),
  updated_at timestamptz not null default pg_catalog.now()
);

alter table public.business_review_settings enable row level security;

revoke all on table public.business_review_settings from public, anon, authenticated;
grant select on table public.business_review_settings to authenticated;

drop policy if exists business_review_settings_member_select on public.business_review_settings;
create policy business_review_settings_member_select
  on public.business_review_settings
  for select
  to authenticated
  using (public.is_business_member(business_id));

-- ---------------------------------------------------------------------------
-- 3. Authenticated RPCs
-- ---------------------------------------------------------------------------

create or replace function public.issue_gift_card(
  p_business_id uuid,
  p_code text,
  p_amount_cents integer,
  p_buyer_name text,
  p_recipient_name text,
  p_recipient_email text default null,
  p_personal_message text default null,
  p_valid_months integer default 12
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_currency text;
  v_code text := pg_catalog.upper(pg_catalog.btrim(p_code));
  v_email text := nullif(pg_catalog.lower(pg_catalog.btrim(coalesce(p_recipient_email, ''))), '');
  v_card public.gift_cards%rowtype;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if v_code !~ '^HIG-[A-Z0-9]{4}-[A-Z0-9]{4}$' then
    raise exception 'invalid_gift_card_code' using errcode = '22023';
  end if;

  if p_amount_cents is null or p_amount_cents not between 500 and 200000 then
    raise exception 'invalid_gift_card_amount' using errcode = '22023';
  end if;

  if p_valid_months is null or p_valid_months not between 1 and 36 then
    raise exception 'invalid_validity_months' using errcode = '22023';
  end if;

  select coalesce(b.currency, 'EUR')
    into v_currency
  from public.businesses b
  where b.id = p_business_id;

  insert into public.gift_cards (
    business_id,
    code,
    initial_amount_cents,
    remaining_amount_cents,
    currency,
    buyer_name,
    recipient_name,
    recipient_email,
    personal_message,
    status,
    expires_at,
    created_by
  )
  values (
    p_business_id,
    v_code,
    p_amount_cents,
    p_amount_cents,
    coalesce(v_currency, 'EUR'),
    pg_catalog.btrim(p_buyer_name),
    pg_catalog.btrim(p_recipient_name),
    v_email,
    nullif(pg_catalog.btrim(coalesce(p_personal_message, '')), ''),
    'active',
    pg_catalog.now() + pg_catalog.make_interval(months => p_valid_months),
    auth.uid()
  )
  returning * into v_card;

  return pg_catalog.jsonb_build_object(
    'id', v_card.id,
    'code', v_card.code,
    'initialAmountCents', v_card.initial_amount_cents,
    'remainingAmountCents', v_card.remaining_amount_cents,
    'currency', v_card.currency,
    'buyerName', v_card.buyer_name,
    'recipientName', v_card.recipient_name,
    'recipientEmail', v_card.recipient_email,
    'personalMessage', v_card.personal_message,
    'status', v_card.status,
    'expiresAt', v_card.expires_at,
    'createdAt', v_card.created_at
  );
end;
$$;

revoke all on function public.issue_gift_card(uuid, text, integer, text, text, text, text, integer) from public, anon;
grant execute on function public.issue_gift_card(uuid, text, integer, text, text, text, text, integer) to authenticated;

create or replace function public.redeem_gift_card(
  p_business_id uuid,
  p_gift_card_id uuid,
  p_amount_cents integer,
  p_request_id uuid,
  p_appointment_id uuid default null,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_card public.gift_cards%rowtype;
  v_existing public.gift_card_redemptions%rowtype;
  v_new_remaining integer;
  v_new_status text;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'invalid_redemption_amount' using errcode = '22023';
  end if;

  -- Idempotency: replayed request returns current card balance without double debit.
  select *
    into v_existing
  from public.gift_card_redemptions r
  where r.business_id = p_business_id
    and r.request_id = p_request_id;

  if found then
    select *
      into v_card
    from public.gift_cards c
    where c.id = v_existing.gift_card_id;

    return pg_catalog.jsonb_build_object(
      'giftCardId', v_card.id,
      'remainingAmountCents', v_card.remaining_amount_cents,
      'status', v_card.status,
      'replayed', true
    );
  end if;

  select *
    into v_card
  from public.gift_cards c
  where c.id = p_gift_card_id
    and c.business_id = p_business_id
  for update;

  if not found then
    raise exception 'gift_card_not_found' using errcode = 'P0002';
  end if;

  if v_card.status <> 'active' then
    raise exception 'gift_card_inactive' using errcode = 'P0001';
  end if;

  if v_card.expires_at < pg_catalog.now() then
    raise exception 'gift_card_expired' using errcode = 'P0001';
  end if;

  if p_amount_cents > v_card.remaining_amount_cents then
    raise exception 'gift_card_insufficient_balance' using errcode = 'P0001';
  end if;

  v_new_remaining := v_card.remaining_amount_cents - p_amount_cents;
  v_new_status := case when v_new_remaining = 0 then 'depleted' else 'active' end;

  insert into public.gift_card_redemptions (
    business_id,
    gift_card_id,
    appointment_id,
    request_id,
    amount_cents,
    note,
    redeemed_by
  )
  values (
    p_business_id,
    v_card.id,
    p_appointment_id,
    p_request_id,
    p_amount_cents,
    nullif(pg_catalog.btrim(coalesce(p_note, '')), ''),
    auth.uid()
  );

  update public.gift_cards
     set remaining_amount_cents = v_new_remaining,
         status = v_new_status,
         updated_at = pg_catalog.now()
   where id = v_card.id;

  return pg_catalog.jsonb_build_object(
    'giftCardId', v_card.id,
    'remainingAmountCents', v_new_remaining,
    'status', v_new_status,
    'replayed', false
  );
end;
$$;

revoke all on function public.redeem_gift_card(uuid, uuid, integer, uuid, uuid, text) from public, anon;
grant execute on function public.redeem_gift_card(uuid, uuid, integer, uuid, uuid, text) to authenticated;

create or replace function public.void_gift_card(
  p_business_id uuid,
  p_gift_card_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated uuid;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  update public.gift_cards
     set status = 'voided',
         updated_at = pg_catalog.now()
   where id = p_gift_card_id
     and business_id = p_business_id
     and status = 'active'
  returning id into v_updated;

  if v_updated is null then
    raise exception 'gift_card_not_found' using errcode = 'P0002';
  end if;

  return pg_catalog.jsonb_build_object('giftCardId', v_updated, 'status', 'voided');
end;
$$;

revoke all on function public.void_gift_card(uuid, uuid) from public, anon;
grant execute on function public.void_gift_card(uuid, uuid) to authenticated;

create or replace function public.upsert_business_review_settings(
  p_business_id uuid,
  p_enabled boolean,
  p_google_review_url text,
  p_delay_hours integer,
  p_custom_message text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text := nullif(pg_catalog.btrim(coalesce(p_google_review_url, '')), '');
  v_msg text := nullif(pg_catalog.btrim(coalesce(p_custom_message, '')), '');
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if v_url is not null and v_url !~ '^https://' then
    raise exception 'invalid_review_url' using errcode = '22023';
  end if;

  if p_delay_hours is null or p_delay_hours not between 1 and 168 then
    raise exception 'invalid_delay_hours' using errcode = '22023';
  end if;

  insert into public.business_review_settings (
    business_id,
    enabled,
    google_review_url,
    delay_hours,
    custom_message,
    updated_at
  )
  values (
    p_business_id,
    coalesce(p_enabled, false),
    v_url,
    p_delay_hours,
    v_msg,
    pg_catalog.now()
  )
  on conflict (business_id) do update
    set enabled = excluded.enabled,
        google_review_url = excluded.google_review_url,
        delay_hours = excluded.delay_hours,
        custom_message = excluded.custom_message,
        updated_at = excluded.updated_at;

  return pg_catalog.jsonb_build_object(
    'enabled', coalesce(p_enabled, false),
    'googleReviewUrl', v_url,
    'delayHours', p_delay_hours,
    'customMessage', v_msg
  );
end;
$$;

revoke all on function public.upsert_business_review_settings(uuid, boolean, text, integer, text) from public, anon;
grant execute on function public.upsert_business_review_settings(uuid, boolean, text, integer, text) to authenticated;
