-- Issuing a gift card always failed (42703): it read businesses.currency,
-- which does not exist. Euros, like the table's default and payments.
-- As in 20261218100000 otherwise.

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
    'EUR',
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
