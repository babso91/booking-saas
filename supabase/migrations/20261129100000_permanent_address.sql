-- Permanent public identity (docs/PUBLIC_ADDRESS_CONTRACT.md, Higani point 30).
--
-- One opaque code per business, printed in its QR code, and every address
-- (slug) it ever had: both outlive the business row and are never given to
-- another one. The row's primary key is the concurrency guarantee.

create table private.business_public_codes (
  code text primary key check (code ~ '^[A-HJKMNP-TV-Z2-9]{10}$'),
  -- Null once the business is deleted: the code leads nowhere, for good.
  business_id uuid unique references public.businesses (id) on delete set null,
  created_at timestamptz not null default pg_catalog.now()
);

create table private.business_slugs (
  slug text primary key check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  business_id uuid references public.businesses (id) on delete set null,
  created_at timestamptz not null default pg_catalog.now()
);

create index business_slugs_business_idx on private.business_slugs (business_id);

revoke all on table private.business_public_codes from public, anon, authenticated;
revoke all on table private.business_slugs from public, anon, authenticated;

-- Kept for good: the only change is losing the business when it is deleted.
create function private.guard_permanent_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op <> 'UPDATE'
    or new.business_id is not null
    or (pg_catalog.to_jsonb(new) - 'business_id') is distinct from (pg_catalog.to_jsonb(old) - 'business_id')
    or exists (select 1 from public.businesses b where b.id = old.business_id) then
    raise exception using errcode = 'P0001', message = 'permanent_identity';
  end if;
  return new;
end;
$$;

create trigger business_public_codes_guard
  before update or delete on private.business_public_codes
  for each row execute function private.guard_permanent_identity();
create trigger business_slugs_guard
  before update or delete on private.business_slugs
  for each row execute function private.guard_permanent_identity();
create trigger business_public_codes_no_truncate
  before truncate on private.business_public_codes
  for each statement execute function private.guard_permanent_identity();
create trigger business_slugs_no_truncate
  before truncate on private.business_slugs
  for each statement execute function private.guard_permanent_identity();

create function private.new_public_code()
returns text
language sql
volatile
set search_path = ''
as $$
  -- 240 = 8 × 30: bytes above it are skipped, so every character is as likely.
  select pg_catalog.string_agg(
    pg_catalog.substr('ABCDEFGHJKMNPQRSTVWXYZ23456789', pg_catalog.get_byte(r.bytes, i) % 30 + 1, 1), ''
  )
  from (
    select b.bytes, i, pg_catalog.row_number() over (order by i) as n
    from (select extensions.gen_random_bytes(64) as bytes) b,
      pg_catalog.generate_series(0, 63) i
    where pg_catalog.get_byte(b.bytes, i) < 240
  ) r
  where r.n <= 10;
$$;

create function private.reserve_business_identity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Waits for a concurrent claim of the same address, then sees its winner.
  insert into private.business_slugs (slug, business_id)
  values (new.slug::text, new.id)
  on conflict (slug) do nothing;
  if not exists (
    select 1 from private.business_slugs s
    where s.slug = new.slug::text and s.business_id = new.id
  ) then
    raise exception using errcode = 'P0001', message = 'slug_taken', hint = 'slug';
  end if;

  if tg_op = 'INSERT' then
    loop
      insert into private.business_public_codes (code, business_id)
      values (private.new_public_code(), new.id)
      on conflict (code) do nothing;
      exit when found;
    end loop;
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Direct writes: every column but the identity (a later column needs its grant)
-- ---------------------------------------------------------------------------

revoke update on table public.businesses from anon, authenticated;
grant update (
  name, description, contact_email, phone, location, logo_path, timezone,
  cancellation_policy, created_by, created_at, updated_at
) on table public.businesses to authenticated;

create trigger businesses_reserve_identity
  after insert or update of slug on public.businesses
  for each row execute function private.reserve_business_identity();

-- The businesses already there; one created meanwhile went through the
-- trigger (nothing here relies on the file being one transaction).
insert into private.business_slugs (slug, business_id)
select b.slug::text, b.id from public.businesses b
on conflict (slug) do nothing;

do $$
declare
  v_id uuid;
begin
  for v_id in select b.id from public.businesses b loop
    loop
      insert into private.business_public_codes (code, business_id)
      values (private.new_public_code(), v_id)
      on conflict do nothing;
      exit when exists (
        select 1 from private.business_public_codes c where c.business_id = v_id
      );
    end loop;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Addresses
-- ---------------------------------------------------------------------------

-- A former address still finds its business: every public read and booking.
create or replace function private.business_id_by_slug(p_slug text)
returns uuid
language sql
stable
set search_path = ''
as $$
  select s.business_id
  from private.business_slugs s
  where s.slug = pg_catalog.lower(pg_catalog.btrim(p_slug));
$$;

create or replace function public.check_slug_availability(p_slug text)
returns table (slug text, available boolean, reason text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_slug text := private.normalize_slug(p_slug);
begin
  if (select auth.uid()) is null then
    raise exception using errcode = '42501', message = 'unauthenticated';
  end if;

  if pg_catalog.char_length(v_slug) < 3 then
    return query select v_slug, false, 'invalid'::text;
  elsif private.is_reserved_slug(v_slug) then
    return query select v_slug, false, 'reserved'::text;
  elsif exists (select 1 from private.business_slugs s where s.slug = v_slug) then
    return query select v_slug, false, 'taken'::text;
  else
    return query select v_slug, true, 'available'::text;
  end if;
end;
$$;

-- The only way for her to change her address. p_expected_slug: the one she
-- was shown (two tabs never overwrite each other). One business holds 10
-- addresses at most, since each one is reserved for good.
create function public.rename_business_slug(
  p_business_id uuid,
  p_expected_slug text,
  p_slug text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slug text := private.normalize_slug(p_slug);
  v_current text;
begin
  if (select auth.uid()) is null then
    raise exception using errcode = '42501', message = 'unauthenticated';
  end if;
  if p_business_id is null or not public.has_business_role(
    p_business_id, array['owner']::public.business_member_role[]
  ) then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  if v_slug is null or pg_catalog.char_length(v_slug) < 3 then
    raise exception using errcode = '22023', message = 'invalid_input', hint = 'slug';
  end if;
  if private.is_reserved_slug(v_slug) then
    raise exception using errcode = 'P0001', message = 'slug_reserved', hint = 'slug';
  end if;

  select b.slug::text into v_current
  from public.businesses b where b.id = p_business_id for update;
  if v_current = v_slug then
    return v_slug;
  end if;
  if v_current is distinct from p_expected_slug then
    raise exception using errcode = 'P0001', message = 'context_changed';
  end if;
  if (select pg_catalog.count(*) from private.business_slugs s where s.business_id = p_business_id) >= 10
    and not exists (
      select 1 from private.business_slugs s where s.slug = v_slug and s.business_id = p_business_id
    ) then
    raise exception using errcode = 'P0001', message = 'rate_limited';
  end if;

  begin
    update public.businesses b
    set slug = v_slug::extensions.citext where b.id = p_business_id;
  exception when unique_violation then
    raise exception using errcode = 'P0001', message = 'slug_taken', hint = 'slug';
  end;
  return v_slug;
end;
$$;

-- ---------------------------------------------------------------------------
-- Domain checks: claimed in turns, by as many workers as needed
-- ---------------------------------------------------------------------------

-- When a check last started; checked_at is when one last reported.
alter table private.site_domains add column attempted_at timestamptz;
create index site_domains_due_idx on private.site_domains (attempted_at nulls first, id)
  where state in ('awaiting_dns', 'provisioning_tls', 'active');

-- A failed or lost check waits its turn like any other: it never starves
-- the rest. Two workers never take the same domain.
create function public.site_domains_claim(p_limit integer, p_every_seconds integer)
returns table (domain_id uuid, hostname text, generation integer, state text, challenge text)
language sql
volatile
security definer
set search_path = ''
as $$
  update private.site_domains u
  set attempted_at = pg_catalog.clock_timestamp()
  from (
    select d.id
    from private.site_domains d
    where ((d.state = 'awaiting_dns' and d.proof_expires_at > pg_catalog.now())
        or d.state in ('provisioning_tls', 'active'))
      and (d.attempted_at is null or d.attempted_at <= pg_catalog.now()
        - pg_catalog.make_interval(secs => greatest(p_every_seconds, 60)))
    order by d.attempted_at nulls first, d.id
    limit least(greatest(p_limit, 1), 100)
    for update skip locked
  ) due
  where u.id = due.id
  returning u.id, u.hostname, u.generation, u.state, u.challenge;
$$;

-- Unchanged but for attempted_at: a check she starts and that fails also stops
-- the redirection to her domain.
create or replace function public.site_domain_begin_check(
  p_business_id uuid,
  p_domain_id uuid,
  p_expected_generation integer,
  p_target text,
  p_fallback text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_domain private.site_domains;
begin
  perform private.site_domain_owner(p_business_id);
  select * into v_domain from private.site_domains d
  where d.id = p_domain_id and d.business_id = p_business_id and d.state <> 'detached'
  for update;
  if v_domain.id is null then
    raise exception using errcode = 'P0002', message = 'domain_unavailable';
  end if;
  if v_domain.generation is distinct from p_expected_generation then
    raise exception using errcode = 'P0001', message = 'domain_generation_changed';
  end if;
  -- A check every 30 seconds at most (the server reads DNS and probes).
  if v_domain.checked_at > pg_catalog.now() - interval '30 seconds' then
    raise exception using errcode = 'P0001', message = 'rate_limited';
  end if;
  if v_domain.state in ('awaiting_dns', 'error') and v_domain.proof_expires_at <= pg_catalog.now() then
    update private.site_domains d
    set generation = d.generation + 1, challenge = private.site_domain_new_challenge(),
        proof_expires_at = pg_catalog.now() + interval '7 days', state = 'awaiting_dns',
        reason = null, updated_at = pg_catalog.now()
    where d.id = v_domain.id;
    -- Answered, not raised: the new challenge must stay.
    return pg_catalog.jsonb_build_object('proofExpired', true);
  end if;
  update private.site_domains d
  set attempted_at = pg_catalog.clock_timestamp() where d.id = v_domain.id;
  return pg_catalog.jsonb_build_object(
    'id', v_domain.id, 'hostname', v_domain.hostname, 'generation', v_domain.generation,
    'state', v_domain.state, 'challenge', v_domain.challenge
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- The code: read by its members, resolved at each scan
-- ---------------------------------------------------------------------------

create function public.business_public_address(p_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception using errcode = '42501', message = 'unauthenticated';
  end if;
  if p_business_id is null or not public.is_business_member(p_business_id) then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  return (
    select pg_catalog.jsonb_build_object('code', c.code)
    from private.business_public_codes c where c.business_id = p_business_id
  );
end;
$$;

-- Where a code leads now; no row for an unknown code or a deleted business.
-- hostname only for her domain with fresh evidence: active, its last check
-- answered over HTTPS less than 2 hours ago, and no later check failed (one
-- still running is given 2 minutes). Checks stopped: her Higani address.
create function public.resolve_public_code(p_code text)
returns table (slug text, hostname text)
language sql
stable
security definer
set search_path = ''
as $$
  select b.slug::text, d.hostname
  from private.business_public_codes c
  join public.businesses b on b.id = c.business_id
  left join private.site_domains d
    on d.business_id = b.id
    and d.state = 'active'
    and d.checked_at > pg_catalog.now() - interval '2 hours'
    and (
      d.attempted_at is null
      or d.checked_at >= d.attempted_at
      or d.attempted_at > pg_catalog.now() - interval '2 minutes'
    )
  where c.code = pg_catalog.upper(p_code);
$$;

revoke all on function private.guard_permanent_identity() from public;
revoke all on function private.new_public_code() from public;
revoke all on function private.reserve_business_identity() from public;
revoke all on function public.rename_business_slug(uuid, text, text) from public, anon;
grant execute on function public.rename_business_slug(uuid, text, text) to authenticated;
revoke all on function public.site_domains_claim(integer, integer) from public, anon, authenticated;
grant execute on function public.site_domains_claim(integer, integer) to service_role;
revoke all on function public.business_public_address(uuid) from public, anon;
grant execute on function public.business_public_address(uuid) to authenticated;
revoke all on function public.resolve_public_code(text) from public;
grant execute on function public.resolve_public_code(text) to anon, authenticated, service_role;
