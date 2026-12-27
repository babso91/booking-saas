-- The look of a business's loyalty card, chosen by the professional and
-- drawn by the interface (docs/LOYALTY_CARD_CONTRACT.md). One per business;
-- none: the standard card. The style lists live in TypeScript; here: who,
-- the size, the shape and the logo.

create table private.loyalty_card_looks (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  -- null: back to the standard card (the version keeps counting).
  look jsonb check (
    pg_catalog.jsonb_typeof(look) = 'object'
    and pg_catalog.octet_length(look::text) <= 2048
  ),
  version integer not null default 0,
  updated_at timestamptz not null default pg_catalog.now()
);

alter table private.loyalty_card_looks enable row level security;
revoke all on table private.loyalty_card_looks from public, anon, authenticated;

-- A logo deleted or revoked since: the card is drawn without it.
create function private.loyalty_card_shown(p_business_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case
    when k.look ->> 'logo' is null or exists (
      select 1 from public.site_assets a
      where a.id::text = k.look ->> 'logo'
        and a.business_id = k.business_id
        and a.status = 'ready'
    ) then k.look
    else k.look || '{"logo": null}'::jsonb
  end
  from private.loyalty_card_looks k
  where k.business_id = p_business_id;
$$;

create function private.loyalty_card_dto(p_business_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'look', private.loyalty_card_shown(p_business_id),
    'version', coalesce((
      select k.version from private.loyalty_card_looks k where k.business_id = p_business_id
    ), 0)
  );
$$;

create function public.loyalty_card_look(p_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_agenda_access(p_business_id);
  return private.loyalty_card_dto(p_business_id);
end;
$$;

-- Replaces the look, based on `p_expected_version` (0 before the first
-- save; version_conflict otherwise). The same look again is a success
-- whatever the version (a retried save). Same rights as the programme.
create function public.loyalty_set_card_look(
  p_business_id uuid,
  p_look jsonb,
  p_expected_version integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_look jsonb := nullif(p_look, 'null'::jsonb);
  v_current private.loyalty_card_looks%rowtype;
begin
  perform private.assert_agenda_access(p_business_id);
  if pg_catalog.jsonb_typeof(v_look) <> 'object'
     or pg_catalog.octet_length(v_look::text) > 2048 then
    raise exception using errcode = '22023', message = 'invalid_input', hint = 'look';
  end if;

  insert into private.loyalty_card_looks (business_id) values (p_business_id)
  on conflict do nothing;
  select k.* into v_current from private.loyalty_card_looks k
  where k.business_id = p_business_id for update;

  if v_current.look is not distinct from v_look then
    return private.loyalty_card_dto(p_business_id);
  end if;
  if v_current.version is distinct from p_expected_version then
    raise exception using errcode = 'P0001', message = 'version_conflict';
  end if;
  if v_look ->> 'logo' is not null and not exists (
    select 1 from public.site_assets a
    where a.id::text = v_look ->> 'logo'
      and a.business_id = p_business_id
      and a.status = 'ready'
  ) then
    raise exception using errcode = 'P0001', message = 'site_asset_unavailable', hint = 'logo';
  end if;

  update private.loyalty_card_looks k
  set look = v_look, version = k.version + 1, updated_at = pg_catalog.now()
  where k.business_id = p_business_id;
  return private.loyalty_card_dto(p_business_id);
end;
$$;

-- The signed-in customer's card in one of HER businesses, site published
-- or not. null: the standard card.
create function public.client_hub_loyalty_card(p_session_token text, p_business_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_account private.client_hub_accounts := private.client_hub_session_account(p_session_token, pg_catalog.now());
begin
  perform private.client_hub_require_client(v_account, p_business_id);
  return private.loyalty_card_shown(p_business_id);
end;
$$;

revoke all on function private.loyalty_card_shown(uuid) from public, anon, authenticated;
revoke all on function private.loyalty_card_dto(uuid) from public, anon, authenticated;
revoke all on function public.loyalty_card_look(uuid) from public, anon, authenticated;
revoke all on function public.loyalty_set_card_look(uuid, jsonb, integer) from public, anon, authenticated;
revoke all on function public.client_hub_loyalty_card(text, uuid) from public, anon, authenticated;
grant execute on function public.loyalty_card_look(uuid) to authenticated;
grant execute on function public.loyalty_set_card_look(uuid, jsonb, integer) to authenticated;
grant execute on function public.client_hub_loyalty_card(text, uuid) to service_role;
