-- Point 38 (Higani): Photos par prestation.
--
-- Dedicated table public.service_photos (leaves public.services untouched so
-- existing upgrade no-rewrite hashes stay unchanged).
--
-- Security model (aligned with site_photos & Claude Cloud backend standards):
--   - Private Storage bucket `service-photos` (public = false, 3 MiB max,
--     JPEG/PNG/WebP only). Zero Storage policy granted to API roles.
--   - RLS enabled + REVOKE ALL on public.service_photos.
--   - Quotas enforced atomically under advisory lock:
--       * max 3 photos per service (`too_many_service_photos`)
--       * max 100 photos per business (`business_photo_quota_exceeded`)
--   - Public read RPC `get_public_service_photos(p_slug)` enforces
--     `private.business_id_by_slug(p_slug)` (unpublished businesses return
--     empty) and never leaks raw `storage_path`.
--   - Service-role helper `private.resolve_public_service_photo(p_slug, p_photo_id)`
--     for the authenticated proxy route `/api/public/service-photos/[slug]/[photoId]`.

-- ---------------------------------------------------------------------------
-- 1. Private Storage bucket
-- ---------------------------------------------------------------------------

do $$
begin
  if pg_catalog.to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'service-photos',
      'service-photos',
      false,
      3145728,
      array['image/jpeg', 'image/png', 'image/webp']
    )
    on conflict (id) do update
    set public = false,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Table: public.service_photos
-- ---------------------------------------------------------------------------

create table public.service_photos (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  service_id uuid not null references public.services(id) on delete cascade,
  storage_path text not null unique
    check (pg_catalog.char_length(storage_path) between 10 and 300),
  mime_type text not null
    check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null
    check (size_bytes between 1 and 3145728),
  alt_text text
    check (alt_text is null or pg_catalog.char_length(alt_text) <= 200),
  position smallint not null default 0
    check (position between 0 and 2),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index service_photos_business_service_idx
  on public.service_photos (business_id, service_id, position asc, created_at asc);

alter table public.service_photos enable row level security;
revoke all on table public.service_photos from public, anon, authenticated;
grant select on table public.service_photos to authenticated;

create policy service_photos_member_select
  on public.service_photos
  for select
  to authenticated
  using (public.is_business_member(business_id));

-- ---------------------------------------------------------------------------
-- 3. Public RPC: get_public_service_photos (published businesses only)
-- ---------------------------------------------------------------------------

create or replace function public.get_public_service_photos(p_slug text)
returns table (
  id uuid,
  service_id uuid,
  alt_text text,
  "position" smallint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id,
    p.service_id,
    p.alt_text,
    p.position
  from public.service_photos p
  join public.services s
    on s.id = p.service_id
   and s.business_id = p.business_id
  where p.business_id = private.business_id_by_slug(p_slug)
    and s.active = true
  order by p.service_id asc, p.position asc, p.created_at asc;
$$;

revoke all on function public.get_public_service_photos(text) from public;
grant execute on function public.get_public_service_photos(text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Service-role RPC: resolve_public_service_photo (for public image proxy)
-- ---------------------------------------------------------------------------

create or replace function public.resolve_public_service_photo(
  p_slug text,
  p_photo_id uuid
)
returns table (
  storage_path text,
  mime_type text,
  size_bytes integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.storage_path,
    p.mime_type,
    p.size_bytes
  from public.service_photos p
  join public.services s
    on s.id = p.service_id
   and s.business_id = p.business_id
  where p.id = p_photo_id
    and p.business_id = private.business_id_by_slug(p_slug)
    and s.active = true
  limit 1;
$$;

revoke all on function public.resolve_public_service_photo(text, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Authenticated RPC: attach_service_photo (atomic quota & position check)
-- ---------------------------------------------------------------------------

create or replace function public.attach_service_photo(
  p_business_id uuid,
  p_service_id uuid,
  p_storage_path text,
  p_mime_type text,
  p_size_bytes integer,
  p_alt_text text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_service_count integer;
  v_business_count integer;
  v_alt text;
  v_inserted public.service_photos%rowtype;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.services s
    where s.id = p_service_id
      and s.business_id = p_business_id
  ) then
    raise exception 'service_not_found' using errcode = 'P0002';
  end if;

  if p_storage_path is null
     or p_storage_path !~ ('^' || p_business_id::text || '/' || p_service_id::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$') then
    raise exception 'invalid_storage_path' using errcode = '22023';
  end if;

  if p_mime_type not in ('image/jpeg', 'image/png', 'image/webp') then
    raise exception 'invalid_mime_type' using errcode = '22023';
  end if;

  if p_size_bytes is null or p_size_bytes not between 1 and 3145728 then
    raise exception 'invalid_photo_size' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('service_photos:' || p_business_id::text, 0)
  );

  select pg_catalog.count(*)::integer
    into v_business_count
  from public.service_photos p
  where p.business_id = p_business_id;

  if v_business_count >= 100 then
    raise exception 'business_photo_quota_exceeded' using errcode = 'P0001';
  end if;

  select pg_catalog.count(*)::integer
    into v_service_count
  from public.service_photos p
  where p.business_id = p_business_id
    and p.service_id = p_service_id;

  if v_service_count >= 3 then
    raise exception 'too_many_service_photos' using errcode = '22023';
  end if;

  v_alt := nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_alt_text, '')), 200), '');

  insert into public.service_photos (
    business_id,
    service_id,
    storage_path,
    mime_type,
    size_bytes,
    alt_text,
    position,
    created_by
  )
  values (
    p_business_id,
    p_service_id,
    p_storage_path,
    p_mime_type,
    p_size_bytes,
    v_alt,
    v_service_count::smallint,
    auth.uid()
  )
  returning * into v_inserted;

  return pg_catalog.jsonb_build_object(
    'id', v_inserted.id,
    'service_id', v_inserted.service_id,
    'storage_path', v_inserted.storage_path,
    'mime_type', v_inserted.mime_type,
    'size_bytes', v_inserted.size_bytes,
    'alt_text', v_inserted.alt_text,
    'position', v_inserted.position,
    'created_at', v_inserted.created_at
  );
end;
$$;

revoke all on function public.attach_service_photo(uuid, uuid, text, text, integer, text) from public, anon;
grant execute on function public.attach_service_photo(uuid, uuid, text, text, integer, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Authenticated RPC: delete_service_photo (compacts remaining positions)
-- ---------------------------------------------------------------------------

create or replace function public.delete_service_photo(
  p_business_id uuid,
  p_photo_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted public.service_photos%rowtype;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('service_photos:' || p_business_id::text, 0)
  );

  delete from public.service_photos p
  where p.id = p_photo_id
    and p.business_id = p_business_id
  returning * into v_deleted;

  if not found then
    raise exception 'photo_not_found' using errcode = 'P0002';
  end if;

  -- Compact positions (0, 1, 2) for the remaining photos of this service.
  with ranked as (
    select
      p.id,
      (row_number() over (order by p.position asc, p.created_at asc) - 1)::smallint as next_pos
    from public.service_photos p
    where p.business_id = p_business_id
      and p.service_id = v_deleted.service_id
  )
  update public.service_photos p
  set position = ranked.next_pos
  from ranked
  where p.id = ranked.id;

  return pg_catalog.jsonb_build_object(
    'id', v_deleted.id,
    'service_id', v_deleted.service_id,
    'storage_path', v_deleted.storage_path
  );
end;
$$;

revoke all on function public.delete_service_photo(uuid, uuid) from public, anon;
grant execute on function public.delete_service_photo(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Authenticated RPC: reorder_service_photos (sets main photo at position 0)
-- ---------------------------------------------------------------------------

create or replace function public.reorder_service_photos(
  p_business_id uuid,
  p_service_id uuid,
  p_photo_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expected_count integer;
  v_matched_count integer;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('service_photos:' || p_business_id::text, 0)
  );

  select pg_catalog.count(*)::integer
    into v_expected_count
  from public.service_photos p
  where p.business_id = p_business_id
    and p.service_id = p_service_id;

  select pg_catalog.count(*)::integer
    into v_matched_count
  from (
    select distinct unnest(coalesce(p_photo_ids, '{}'::uuid[])) as id
  ) incoming
  join public.service_photos p
    on p.id = incoming.id
   and p.business_id = p_business_id
   and p.service_id = p_service_id;

  if v_matched_count <> v_expected_count
     or coalesce(pg_catalog.array_length(p_photo_ids, 1), 0) <> v_expected_count then
    raise exception 'invalid_photo_order' using errcode = '22023';
  end if;

  update public.service_photos p
  set position = (ord.pos - 1)::smallint
  from pg_catalog.unnest(p_photo_ids) with ordinality as ord(id, pos)
  where p.id = ord.id
    and p.business_id = p_business_id
    and p.service_id = p_service_id;
end;
$$;

revoke all on function public.reorder_service_photos(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.reorder_service_photos(uuid, uuid, uuid[]) to authenticated;
