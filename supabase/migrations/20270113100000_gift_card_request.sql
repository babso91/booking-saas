-- A cut while creating a gift card, then a retry, could create two cards.
-- The same request now returns the card already created; the same request
-- with other details is refused (idempotency_conflict). Without a request
-- id (the code online before this migration): as before.
-- As in 20261229100000 otherwise.

alter table public.gift_cards
  add column request_id uuid,
  add constraint gift_cards_request_unique unique (business_id, request_id);

-- Dropped, not overloaded: two versions would make the call ambiguous.
drop function public.issue_gift_card(uuid, text, integer, text, text, text, text, integer);

create function public.issue_gift_card(
  p_business_id uuid,
  p_code text,
  p_amount_cents integer,
  p_buyer_name text,
  p_recipient_name text,
  p_recipient_email text default null,
  p_personal_message text default null,
  p_valid_months integer default 12,
  p_request_id uuid default null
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
    created_by,
    request_id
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
    auth.uid(),
    p_request_id
  )
  on conflict (business_id, request_id) do nothing
  returning * into v_card;

  if v_card.id is null then
    select g.* into v_card
    from public.gift_cards g
    where g.business_id = p_business_id and g.request_id = p_request_id;

    if v_card.initial_amount_cents <> p_amount_cents
      or v_card.buyer_name <> pg_catalog.btrim(p_buyer_name)
      or v_card.recipient_name <> pg_catalog.btrim(p_recipient_name)
      or v_card.recipient_email is distinct from v_email
      or v_card.personal_message is distinct from nullif(pg_catalog.btrim(coalesce(p_personal_message, '')), '') then
      raise exception using errcode = 'P0001', message = 'idempotency_conflict';
    end if;
  end if;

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

revoke all on function public.issue_gift_card(uuid, text, integer, text, text, text, text, integer, uuid) from public, anon;
grant execute on function public.issue_gift_card(uuid, text, integer, text, text, text, text, integer, uuid) to authenticated;
