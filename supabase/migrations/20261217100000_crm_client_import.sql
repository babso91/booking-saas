-- Real Backend for CSV CRM Client Import (docs/CRM_IMPORT_BACKEND_CONTRACT.md).
--
-- Reserved Gemini migration range: 20261215* - 20261219*.
-- Implements the exact invariants of docs/CRM_IMPORT_PROPOSAL.md (R3-03):
-- - Preview never writes to public.clients.
-- - Phone-only matches are ALWAYS `conflict / shared_phone` (never merged).
-- - Commit re-checks public.clients row by row (`conflict / contact_changed`).
-- - Idempotent by `(business_id, commit_request_id)` and guarded by `mapping_version`.

-- ---------------------------------------------------------------------------
-- 1. Tables: crm_import_jobs & crm_import_rows
-- ---------------------------------------------------------------------------

create table if not exists public.crm_import_jobs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  file_name text not null check (pg_catalog.char_length(pg_catalog.btrim(file_name)) between 1 and 200),
  mapping_version text not null check (pg_catalog.char_length(mapping_version) between 8 and 128),
  status text not null default 'preview'
    check (status in ('preview', 'completed', 'completed_with_errors')),
  commit_request_id uuid,
  total_rows integer not null default 0 check (total_rows between 0 and 2000),
  created_count integer not null default 0 check (created_count >= 0),
  created_at timestamptz not null default pg_catalog.now(),
  committed_at timestamptz,
  unique (business_id, commit_request_id)
);

create index if not exists crm_import_jobs_business_idx
  on public.crm_import_jobs (business_id, created_at desc);

alter table public.crm_import_jobs enable row level security;

revoke all on table public.crm_import_jobs from public, anon, authenticated;
grant select on table public.crm_import_jobs to authenticated;

drop policy if exists crm_import_jobs_member_select on public.crm_import_jobs;
create policy crm_import_jobs_member_select
  on public.crm_import_jobs
  for select
  to authenticated
  using (public.is_business_member(business_id));

create table if not exists public.crm_import_rows (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.crm_import_jobs (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  row_number integer not null check (row_number >= 2),
  row_digest text not null check (pg_catalog.char_length(row_digest) between 8 and 128),
  first_name text,
  last_name text,
  email text,
  phone text,
  tags text,
  display_name text not null default '',
  state text not null check (state in ('create', 'unchanged', 'conflict', 'invalid')),
  reason text check (
    reason is null or reason in (
      'duplicate_in_file',
      'existing_contact',
      'shared_phone',
      'missing_contact',
      'invalid_email',
      'contact_changed'
    )
  ),
  imported_client_id uuid references public.clients (id) on delete set null,
  unique (job_id, row_number)
);

create index if not exists crm_import_rows_job_idx
  on public.crm_import_rows (job_id, row_number asc);

alter table public.crm_import_rows enable row level security;

revoke all on table public.crm_import_rows from public, anon, authenticated;
grant select on table public.crm_import_rows to authenticated;

drop policy if exists crm_import_rows_member_select on public.crm_import_rows;
create policy crm_import_rows_member_select
  on public.crm_import_rows
  for select
  to authenticated
  using (public.is_business_member(business_id));

-- ---------------------------------------------------------------------------
-- 2. Helper: normalize phone digits for shared-phone detection (no merge)
-- ---------------------------------------------------------------------------

create or replace function private.crm_import_phone_digits(p_value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(pg_catalog.regexp_replace(coalesce(p_value, ''), '[^0-9]+', '', 'g'), '');
$$;

revoke all on function private.crm_import_phone_digits(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Authenticated RPC: preview_crm_import (writes ONLY to import job/rows)
-- ---------------------------------------------------------------------------

create or replace function public.preview_crm_import(
  p_business_id uuid,
  p_file_name text,
  p_mapping_version text,
  p_rows jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job_id uuid;
  v_row jsonb;
  v_row_number integer;
  v_digest text;
  v_first text;
  v_last text;
  v_email_raw text;
  v_email_canon text;
  v_phone text;
  v_phone_digits text;
  v_tags text;
  v_display text;
  v_state text;
  v_reason text;
  v_seen_emails text[] := '{}'::text[];
  v_email_exists boolean;
  v_phone_exists boolean;
  v_out_rows jsonb;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if pg_catalog.jsonb_typeof(coalesce(p_rows, '[]'::jsonb)) <> 'array' then
    raise exception 'file_unreadable' using errcode = '22023';
  end if;

  if pg_catalog.jsonb_array_length(coalesce(p_rows, '[]'::jsonb)) > 2000 then
    raise exception 'file_too_large' using errcode = '22023';
  end if;

  insert into public.crm_import_jobs (
    business_id,
    created_by,
    file_name,
    mapping_version,
    status,
    total_rows
  )
  values (
    p_business_id,
    auth.uid(),
    pg_catalog.left(pg_catalog.btrim(coalesce(p_file_name, 'import.csv')), 200),
    p_mapping_version,
    'preview',
    pg_catalog.jsonb_array_length(coalesce(p_rows, '[]'::jsonb))
  )
  returning id into v_job_id;

  for v_row in
    select value from pg_catalog.jsonb_array_elements(coalesce(p_rows, '[]'::jsonb))
  loop
    v_row_number := (v_row ->> 'rowNumber')::integer;
    v_digest := coalesce(v_row ->> 'digest', pg_catalog.md5(v_row::text));
    v_first := nullif(pg_catalog.left(pg_catalog.btrim(coalesce(v_row ->> 'firstName', '')), 120), '');
    v_last := nullif(pg_catalog.left(pg_catalog.btrim(coalesce(v_row ->> 'lastName', '')), 120), '');
    v_email_raw := nullif(pg_catalog.btrim(coalesce(v_row ->> 'email', '')), '');
    v_phone := nullif(pg_catalog.left(pg_catalog.btrim(coalesce(v_row ->> 'phone', '')), 30), '');
    v_tags := nullif(pg_catalog.left(pg_catalog.btrim(coalesce(v_row ->> 'tags', '')), 500), '');
    v_phone_digits := private.crm_import_phone_digits(v_phone);

    v_display := coalesce(
      nullif(pg_catalog.btrim(pg_catalog.concat_ws(' ', v_first, v_last)), ''),
      v_email_raw,
      v_phone,
      'Ligne ' || v_row_number::text
    );

    v_email_canon := null;
    v_state := 'create';
    v_reason := null;

    if v_email_raw is null and v_phone is null then
      v_state := 'invalid';
      v_reason := 'missing_contact';
    elsif v_email_raw is not null then
      if pg_catalog.char_length(v_email_raw) > 254
         or v_email_raw !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
        v_state := 'invalid';
        v_reason := 'invalid_email';
      else
        v_email_canon := private.canonical_email(v_email_raw);
        if v_email_canon = any(v_seen_emails) then
          v_state := 'conflict';
          v_reason := 'duplicate_in_file';
        else
          v_seen_emails := pg_catalog.array_append(v_seen_emails, v_email_canon);
          select exists (
            select 1
            from public.clients c
            where c.business_id = p_business_id
              and c.email is not null
              and private.canonical_email(c.email::text) = v_email_canon
          )
            into v_email_exists;

          if v_email_exists then
            v_state := 'unchanged';
            v_reason := 'existing_contact';
          end if;
        end if;
      end if;
    else
      -- Phone only: never merge silently; flag if another client already uses this phone.
      if v_phone_digits is null or pg_catalog.char_length(v_phone_digits) < 6 then
        v_state := 'invalid';
        v_reason := 'missing_contact';
      else
        select exists (
          select 1
          from public.clients c
          where c.business_id = p_business_id
            and c.phone is not null
            and private.crm_import_phone_digits(c.phone) = v_phone_digits
        )
          into v_phone_exists;

        if v_phone_exists then
          v_state := 'conflict';
          v_reason := 'shared_phone';
        end if;
      end if;
    end if;

    insert into public.crm_import_rows (
      job_id,
      business_id,
      row_number,
      row_digest,
      first_name,
      last_name,
      email,
      phone,
      tags,
      display_name,
      state,
      reason
    )
    values (
      v_job_id,
      p_business_id,
      v_row_number,
      v_digest,
      v_first,
      v_last,
      v_email_canon,
      v_phone,
      v_tags,
      v_display,
      v_state,
      v_reason
    );
  end loop;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'rowNumber', r.row_number,
        'state', r.state,
        'reason', r.reason,
        'displayName', r.display_name
      )
      order by r.row_number asc
    ),
    '[]'::jsonb
  )
    into v_out_rows
  from public.crm_import_rows r
  where r.job_id = v_job_id;

  return pg_catalog.jsonb_build_object(
    'jobId', v_job_id,
    'mappingVersion', p_mapping_version,
    'rows', v_out_rows
  );
end;
$$;

revoke all on function public.preview_crm_import(uuid, text, text, jsonb) from public, anon;
grant execute on function public.preview_crm_import(uuid, text, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Authenticated RPC: commit_crm_import (re-reads public.clients row by row)
-- ---------------------------------------------------------------------------

create or replace function public.commit_crm_import(
  p_business_id uuid,
  p_job_id uuid,
  p_mapping_version text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.crm_import_jobs%rowtype;
  v_replayed public.crm_import_jobs%rowtype;
  v_row public.crm_import_rows%rowtype;
  v_exists boolean;
  v_new_client_id uuid;
  v_created integer := 0;
  v_job_create_count integer := 0;
  v_daily_created integer := 0;
  v_has_issues boolean := false;
  v_final_status text;
  v_out_rows jsonb;
  v_first_name text;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  -- Idempotency check: same request_id already committed returns its exact stored result.
  select *
    into v_replayed
  from public.crm_import_jobs j
  where j.business_id = p_business_id
    and j.commit_request_id = p_request_id;

  if found then
    select coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'rowNumber', r.row_number,
          'state', r.state,
          'reason', r.reason,
          'displayName', r.display_name
        )
        order by r.row_number asc
      ),
      '[]'::jsonb
    )
      into v_out_rows
    from public.crm_import_rows r
    where r.job_id = v_replayed.id;

    return pg_catalog.jsonb_build_object(
      'status', v_replayed.status,
      'rows', v_out_rows
    );
  end if;

  select *
    into v_job
  from public.crm_import_jobs j
  where j.id = p_job_id
    and j.business_id = p_business_id
  for update;

  if not found then
    raise exception 'import_job_not_found' using errcode = 'P0002';
  end if;

  if v_job.mapping_version <> p_mapping_version then
    raise exception 'import_version_conflict' using errcode = 'P0001';
  end if;

  if v_job.status <> 'preview' then
    -- Already committed under another request id: return current state cleanly.
    select coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'rowNumber', r.row_number,
          'state', r.state,
          'reason', r.reason,
          'displayName', r.display_name
        )
        order by r.row_number asc
      ),
      '[]'::jsonb
    )
      into v_out_rows
    from public.crm_import_rows r
    where r.job_id = v_job.id;

    return pg_catalog.jsonb_build_object(
      'status', v_job.status,
      'rows', v_out_rows
    );
  end if;

  -- Enforce per-import (2 000 rows) and daily per-business (5 000 created rows / 24h) quotas.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('crm_import_quota:' || p_business_id::text, 0)
  );

  select pg_catalog.count(*)::integer
    into v_job_create_count
  from public.crm_import_rows r
  where r.job_id = v_job.id
    and r.state = 'create';

  if v_job.total_rows > 2000 or v_job_create_count > 2000 then
    raise exception 'file_too_large' using errcode = '22023';
  end if;

  select coalesce(pg_catalog.sum(j.created_count), 0)::integer
    into v_daily_created
  from public.crm_import_jobs j
  where j.business_id = p_business_id
    and j.committed_at is not null
    and j.committed_at > now() - interval '24 hours';

  if v_daily_created + v_job_create_count > 5000 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  for v_row in
    select *
    from public.crm_import_rows r
    where r.job_id = v_job.id
    order by r.row_number asc
  loop
    if v_row.state <> 'create' then
      if v_row.state in ('conflict', 'invalid') then
        v_has_issues := true;
      end if;
      continue;
    end if;

    -- Re-read public.clients at commit time: never merge silently if created meanwhile.
    v_exists := false;
    if v_row.email is not null then
      select exists (
        select 1
        from public.clients c
        where c.business_id = p_business_id
          and c.email is not null
          and private.canonical_email(c.email::text) = v_row.email
      )
        into v_exists;
    elsif v_row.phone is not null then
      select exists (
        select 1
        from public.clients c
        where c.business_id = p_business_id
          and c.phone is not null
          and private.crm_import_phone_digits(c.phone) = private.crm_import_phone_digits(v_row.phone)
      )
        into v_exists;
    end if;

    if v_exists then
      v_has_issues := true;
      update public.crm_import_rows
         set state = 'conflict',
             reason = 'contact_changed'
       where id = v_row.id;
      continue;
    end if;

    -- Fallback first_name when only email/phone was provided.
    v_first_name := coalesce(
      v_row.first_name,
      nullif(pg_catalog.split_part(coalesce(v_row.email, ''), '@', 1), ''),
      v_row.phone,
      'Client'
    );
    v_first_name := pg_catalog.left(pg_catalog.btrim(v_first_name), 120);

    insert into public.clients (
      business_id,
      first_name,
      last_name,
      email,
      phone,
      internal_notes
    )
    values (
      p_business_id,
      v_first_name,
      v_row.last_name,
      v_row.email,
      v_row.phone,
      case when v_row.tags is not null then 'Import CSV : ' || v_row.tags end
    )
    returning id into v_new_client_id;

    update public.crm_import_rows
       set imported_client_id = v_new_client_id
     where id = v_row.id;

    v_created := v_created + 1;
  end loop;

  v_final_status := case
    when v_has_issues then 'completed_with_errors'
    else 'completed'
  end;

  update public.crm_import_jobs
     set status = v_final_status,
         commit_request_id = p_request_id,
         created_count = v_created,
         committed_at = pg_catalog.now()
   where id = v_job.id;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'rowNumber', r.row_number,
        'state', r.state,
        'reason', r.reason,
        'displayName', r.display_name
      )
      order by r.row_number asc
    ),
    '[]'::jsonb
  )
    into v_out_rows
  from public.crm_import_rows r
  where r.job_id = v_job.id;

  return pg_catalog.jsonb_build_object(
    'status', v_final_status,
    'rows', v_out_rows
  );
end;
$$;

revoke all on function public.commit_crm_import(uuid, uuid, text, uuid) from public, anon;
grant execute on function public.commit_crm_import(uuid, uuid, text, uuid) to authenticated;
