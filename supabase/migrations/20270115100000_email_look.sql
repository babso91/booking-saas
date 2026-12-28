-- The look of a business's emails to its customers, chosen by the
-- professional (docs/EMAIL_LOOK_CONTRACT.md). One per business; none: the
-- default model. The shape and its closed lists live in TypeScript, which
-- reads it again before every send; here: who, the size, the logo and the
-- images.

-- Private: only the server reads and writes the files, named by their id.
do $$
begin
  if pg_catalog.to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'email-images', 'email-images', false, 1048576,
      array['image/gif', 'image/webp', 'image/png', 'image/jpeg']
    )
    on conflict (id) do update
    set public = false,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;
  end if;
end;
$$;

create table private.email_looks (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  -- null: back to the default model (the version keeps counting).
  look jsonb check (
    pg_catalog.jsonb_typeof(look) = 'object'
    and pg_catalog.octet_length(look::text) <= 16384
  ),
  version integer not null default 0,
  updated_at timestamptz not null default pg_catalog.now()
);

-- An image never changes: an email already sent keeps its own. The row
-- comes before its file and leaves after it, so no file is ever forgotten.
create table private.email_images (
  id uuid primary key default gen_random_uuid(),
  -- null: the business is gone, the file goes at the next cleanup.
  business_id uuid references public.businesses (id) on delete set null,
  kind text not null
    check (kind in ('cardGif', 'cardWebp', 'still', 'frieze', 'motif', 'background')),
  -- In a saved look at least once: an email may show it.
  used boolean not null default false,
  -- null: in the current look.
  unused_since timestamptz default pg_catalog.now(),
  purging boolean not null default false,
  created_at timestamptz not null default pg_catalog.now()
);

create index email_images_business_idx on private.email_images (business_id, created_at);
create index email_images_unused_idx on private.email_images (unused_since)
  where unused_since is not null;

alter table private.email_looks enable row level security;
alter table private.email_images enable row level security;
revoke all on table private.email_looks from public, anon, authenticated;
revoke all on table private.email_images from public, anon, authenticated;

-- A logo deleted or revoked since: the email goes without it.
create function private.email_look_shown(p_business_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case
    when k.look #>> '{card,logo}' is null or exists (
      select 1 from public.site_assets a
      where a.id::text = k.look #>> '{card,logo}'
        and a.business_id = k.business_id
        and a.status = 'ready'
    ) then k.look
    else pg_catalog.jsonb_set(k.look, '{card,logo}', 'null'::jsonb)
  end
  from private.email_looks k
  where k.business_id = p_business_id;
$$;

create function private.email_look_dto(p_business_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'look', private.email_look_shown(p_business_id),
    'version', coalesce((
      select k.version from private.email_looks k where k.business_id = p_business_id
    ), 0)
  );
$$;

create function public.email_look(p_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_agenda_access(p_business_id);
  return private.email_look_dto(p_business_id);
end;
$$;

-- Replaces the look, based on `p_expected_version` (0 before the first
-- save; version_conflict otherwise). The same look again is a success
-- whatever the version (a retried save).
create function public.email_set_look(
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
  v_images jsonb := coalesce(nullif(v_look -> 'images', 'null'::jsonb), '{}'::jsonb);
  v_current private.email_looks%rowtype;
begin
  perform private.assert_agenda_access(p_business_id);
  if pg_catalog.jsonb_typeof(v_look) <> 'object'
     or pg_catalog.octet_length(v_look::text) > 16384
     or pg_catalog.jsonb_typeof(v_images) <> 'object' then
    raise exception using errcode = '22023', message = 'invalid_input', hint = 'look';
  end if;

  insert into private.email_looks (business_id) values (p_business_id)
  on conflict do nothing;
  select k.* into v_current from private.email_looks k
  where k.business_id = p_business_id for update;

  if v_current.look is not distinct from v_look then
    return private.email_look_dto(p_business_id);
  end if;
  if v_current.version is distinct from p_expected_version then
    raise exception using errcode = 'P0001', message = 'version_conflict';
  end if;
  if v_look #>> '{card,logo}' is not null and not exists (
    select 1 from public.site_assets a
    where a.id::text = v_look #>> '{card,logo}'
      and a.business_id = p_business_id
      and a.status = 'ready'
  ) then
    raise exception using errcode = 'P0001', message = 'site_asset_unavailable', hint = 'logo';
  end if;

  -- Locked: the cleanup cannot take one of them meanwhile.
  perform 1 from private.email_images i
  where i.business_id = p_business_id
    and i.id::text in (select e.value from pg_catalog.jsonb_each_text(v_images) e)
  order by i.id for update;
  if exists (
    select 1 from pg_catalog.jsonb_each_text(v_images) e
    where e.value is not null and not exists (
      select 1 from private.email_images i
      where i.id::text = e.value
        and i.kind = e.key
        and i.business_id = p_business_id
        and not i.purging
    )
  ) then
    raise exception using errcode = 'P0001', message = 'email_image_unavailable', hint = 'images';
  end if;

  update private.email_images i
  set unused_since = pg_catalog.now()
  where i.business_id = p_business_id
    and i.unused_since is null
    and not exists (
      select 1 from pg_catalog.jsonb_each_text(v_images) e where e.value = i.id::text
    );
  update private.email_images i
  set unused_since = null, used = true
  where i.business_id = p_business_id
    and i.id::text in (select e.value from pg_catalog.jsonb_each_text(v_images) e);

  update private.email_looks k
  set look = v_look, version = k.version + 1, updated_at = pg_catalog.now()
  where k.business_id = p_business_id;
  return private.email_look_dto(p_business_id);
end;
$$;

-- Announces an image before its file is stored: 50 a day per business.
create function public.email_image_add(p_business_id uuid, p_kind text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.assert_agenda_access(p_business_id);
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('email_images:' || p_business_id::text, 0)
  );
  if (
    select pg_catalog.count(*) from private.email_images i
    where i.business_id = p_business_id
      and i.created_at > pg_catalog.now() - interval '1 day'
  ) >= 50 then
    raise exception using errcode = 'P0001', message = 'rate_limited';
  end if;
  insert into private.email_images (business_id, kind)
  values (p_business_id, p_kind)
  returning id into v_id;
  return v_id;
end;
$$;

-- What a sender needs: the look of the business, or of the business behind
-- a waiting list offer. null: the default model.
create function public.email_look_to_send(
  p_business_id uuid default null,
  p_offer_id uuid default null
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.email_look_shown(coalesce(
    p_business_id,
    (select o.business_id from private.waitlist_offers o where o.id = p_offer_id)
  ));
$$;

-- The images to delete: never saved (a day), replaced (twelve months), or
-- of a business that is gone. Claimed ones stay due until
-- email_images_purged says their file is deleted.
create function public.email_images_to_purge(p_limit integer)
returns setof uuid
language sql
volatile
security definer
set search_path = ''
as $$
  update private.email_images i
  set purging = true
  where i.id in (
    select d.id from private.email_images d
    where d.purging
       or d.business_id is null
       or d.unused_since < pg_catalog.now()
          - case when d.used then interval '12 months' else interval '1 day' end
    order by d.created_at
    limit least(greatest(p_limit, 1), 500)
    for update skip locked
  )
  returning i.id;
$$;

create function public.email_images_purged(p_ids uuid[])
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  delete from private.email_images i where i.id = any (p_ids) and i.purging;
$$;

revoke all on function private.email_look_shown(uuid) from public, anon, authenticated;
revoke all on function private.email_look_dto(uuid) from public, anon, authenticated;
revoke all on function public.email_look(uuid) from public, anon, authenticated;
revoke all on function public.email_set_look(uuid, jsonb, integer) from public, anon, authenticated;
revoke all on function public.email_image_add(uuid, text) from public, anon, authenticated;
revoke all on function public.email_look_to_send(uuid, uuid) from public, anon, authenticated;
revoke all on function public.email_images_to_purge(integer) from public, anon, authenticated;
revoke all on function public.email_images_purged(uuid[]) from public, anon, authenticated;
grant execute on function public.email_look(uuid) to authenticated;
grant execute on function public.email_set_look(uuid, jsonb, integer) to authenticated;
grant execute on function public.email_image_add(uuid, text) to authenticated;
grant execute on function public.email_look_to_send(uuid, uuid) to service_role;
grant execute on function public.email_images_to_purge(integer) to service_role;
grant execute on function public.email_images_purged(uuid[]) to service_role;
