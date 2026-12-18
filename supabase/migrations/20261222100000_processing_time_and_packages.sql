begin;
-- Keep appointments.occupied_window as the client's entire visit. Only the
-- professional capacity is split. Historical appointments stay continuous.
create table if not exists private.processing_rules (
 business_id uuid not null,service_id uuid primary key,
 application_min int not null check(application_min between 1 and 720),
 processing_min int not null check(processing_min between 1 and 720),
 finish_min int not null check(finish_min between 1 and 720),
 foreign key(service_id,business_id) references public.services(id,business_id) on delete cascade
);
create table if not exists private.appointment_work (
 id uuid primary key,business_id uuid not null,
 foreign key(id,business_id) references public.appointments(id,business_id) on delete cascade,
 status public.appointment_status not null,
 occupied_window tstzmultirange not null,
 application_min int,processing_min int,
 constraint appointments_no_overlap exclude using gist (
  business_id with =,occupied_window with &&
 ) where(status<>'cancelled')
);
revoke all on private.appointment_work,private.processing_rules from public,anon,authenticated;
-- Lock writers until the replacement GiST constraint covers every old row.
lock table public.appointments in share row exclusive mode;
insert into private.appointment_work(id,business_id,status,occupied_window)
select a.id,a.business_id,a.status,tstzmultirange(a.occupied_window) from public.appointments a
where not exists(select from private.appointment_work w where w.id=a.id);
alter table public.appointments drop constraint if exists appointments_no_overlap;

create or replace function public.service_processing(p_business_id uuid,p_service_id uuid,p_phases jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare duration int; r private.processing_rules;
begin
 if not public.has_business_role(p_business_id,array['owner','admin']::public.business_member_role[]) then
  raise exception 'forbidden' using errcode='42501';end if;
 if p_phases is not null then perform private.lock_business_schedule(p_business_id);end if;
 select duration_minutes into duration from public.services where business_id=p_business_id and id=p_service_id;
 if not found then raise exception 'service_not_found';end if;
 if p_phases='{"enabled":false}'::jsonb then
  delete from private.processing_rules where service_id=p_service_id;
 elsif p_phases is not null then
  insert into private.processing_rules values(p_business_id,p_service_id,(p_phases->>'applicationMin')::int,
   (p_phases->>'processingMin')::int,(p_phases->>'finishMin')::int)
  on conflict(service_id) do update set application_min=excluded.application_min,processing_min=excluded.processing_min,finish_min=excluded.finish_min
  returning * into r;
  if r.application_min+r.processing_min+r.finish_min<>duration then raise exception 'invalid_input' using errcode='22023';end if;
 end if;
 select * into r from private.processing_rules where service_id=p_service_id;
 if not found then return '{"enabled":false}'::jsonb;end if;
 return jsonb_build_object('enabled',true,'applicationMin',r.application_min,'processingMin',r.processing_min,'finishMin',r.finish_min);
end;$$;

-- If a service changes length its old division is no longer applicable.
create or replace function private.clear_processing()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.duration_minutes<>old.duration_minutes then
  delete from private.processing_rules where service_id=new.id;
 end if;
 return new;
end;$$;
create or replace trigger processing_service_duration after update of duration_minutes on public.services
 for each row execute function private.clear_processing();

create or replace function private.sync_work()
returns trigger language plpgsql security definer set search_path='' as $$
declare app int; pause int; busy tstzmultirange:=tstzmultirange(new.occupied_window);
begin
 if tg_op='UPDATE' and old.service_id=new.service_id and old.duration_minutes_snapshot=new.duration_minutes_snapshot then
  select w.application_min,w.processing_min into app,pause from private.appointment_work w where w.id=new.id;
 else
  select r.application_min,r.processing_min into app,pause from private.processing_rules r
   where r.service_id=new.service_id and r.business_id=new.business_id
    and new.duration_minutes_snapshot>=r.application_min+r.processing_min+r.finish_min;
 end if;
 if pause is not null and new.starts_at+make_interval(mins=>app+pause)<new.ends_at then
  busy:=busy-tstzmultirange(tstzrange(new.starts_at+make_interval(mins=>app),new.starts_at+make_interval(mins=>app+pause),'[)'));
 end if;
 insert into private.appointment_work values(new.id,new.business_id,new.status,busy,app,pause)
 on conflict(id) do update set status=excluded.status,occupied_window=excluded.occupied_window,
  application_min=excluded.application_min,processing_min=excluded.processing_min;
 return new;
end;$$;
revoke all on function private.sync_work(),private.clear_processing() from public,anon,authenticated;
create or replace trigger aa_work_capacity after insert or update of status,starts_at,ends_at,service_id,duration_minutes_snapshot,buffer_minutes_snapshot on public.appointments
 for each row execute function private.sync_work();

-- Same as 20261115120000 with the capacity read from appointment_work.
create or replace function private.compute_available_slots(
  p_business_id uuid,
  p_date date,
  p_now timestamptz,
  p_timezone text,
  p_duration_minutes integer,
  p_slot_interval_minutes integer,
  p_buffer_minutes integer,
  p_minimum_notice_minutes integer,
  p_maximum_advance_days integer,
  p_ignore_appointment uuid default null
)
returns table (starts_at timestamptz, ends_at timestamptz)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_duration interval := pg_catalog.make_interval(mins => p_duration_minutes);
  v_step interval := pg_catalog.make_interval(mins => p_slot_interval_minutes);
  v_buffer interval := pg_catalog.make_interval(mins => p_buffer_minutes);
  v_earliest timestamptz;
  v_latest timestamptz;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_open pg_catalog.tstzmultirange;
  v_unavailable pg_catalog.tstzmultirange;
  v_usable pg_catalog.tstzmultirange;
  v_occupied pg_catalog.tstzmultirange;
begin
  if p_date is null or p_now is null or p_timezone is null then
    return;
  end if;

  v_earliest := p_now + pg_catalog.make_interval(mins => p_minimum_notice_minutes);
  v_latest := private.local_day_start(
    private.local_date_of(p_now, p_timezone) + p_maximum_advance_days + 1,
    p_timezone
  );
  v_day_start := private.local_day_start(p_date, p_timezone);
  v_day_end := private.local_day_start(p_date + 1, p_timezone);

  if v_day_start >= v_day_end
    or v_day_end <= v_earliest
    or v_day_start >= v_latest then
    return;
  end if;

  v_open := private.opening_ranges(p_business_id, p_date, p_timezone);

  if v_open is null then
    return;
  end if;

  select coalesce(
    pg_catalog.range_agg(pg_catalog.tstzrange(e.starts_at, e.ends_at, '[)')),
    '{}'::pg_catalog.tstzmultirange
  )
  into v_unavailable
  from public.availability_exceptions e
  where e.business_id = p_business_id
    and e.kind in ('closed', 'blocked')
    and e.starts_at < v_day_end
    and e.ends_at > v_day_start;

  v_usable := v_open - v_unavailable;

  select coalesce(
    pg_catalog.range_agg(a.occupied_window),
    '{}'::pg_catalog.tstzmultirange
  )
  into v_occupied
  from private.appointment_work a
  where a.business_id = p_business_id
    and a.status <> 'cancelled'
    and (p_ignore_appointment is null or a.id <> p_ignore_appointment)
    and a.occupied_window && pg_catalog.tstzrange(
      v_day_start - interval '24 hours',
      v_day_end + interval '24 hours',
      '[)'
    );

  v_occupied := v_occupied + private.external_busy(
    p_business_id,
    v_day_start - interval '24 hours',
    v_day_end + interval '24 hours'
  );

  return query
  select candidate.slot_start, candidate.slot_start + v_duration
  from pg_catalog.unnest(v_open) as open_range
  cross join lateral pg_catalog.generate_series(
    pg_catalog.lower(open_range),
    pg_catalog.upper(open_range) - v_duration,
    v_step
  ) as candidate(slot_start)
  where candidate.slot_start >= v_earliest
    and candidate.slot_start < v_latest
    and v_usable @> pg_catalog.tstzrange(
      candidate.slot_start,
      candidate.slot_start + v_duration,
      '[)'
    )
    and not v_occupied && pg_catalog.tstzrange(
      candidate.slot_start,
      candidate.slot_start + v_duration + v_buffer,
      '[)'
    )
  order by candidate.slot_start;
end;
$$;

-- Same as 20261115130000 with the capacity read from appointment_work.
create or replace function private.series_collides(
  p_business_id uuid,
  p_start timestamptz,
  p_minutes integer,
  p_buffer integer
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from private.appointment_work a
    where a.business_id = p_business_id
      and a.status <> 'cancelled'
      and a.occupied_window && pg_catalog.tstzrange(
        p_start, p_start + pg_catalog.make_interval(mins => p_minutes + p_buffer), '[)')
  );
$$;

-- One named package belongs to one client, service and business. No guest
-- can debit a balance by typing another person's email.
create table if not exists private.session_packages(
 id uuid primary key default gen_random_uuid(), business_id uuid not null,
 client_id uuid not null, service_id uuid not null, issue_request uuid not null,
 title text not null check(length(btrim(title)) between 1 and 100),
 sessions int not null check(sessions between 1 and 1000), remaining int not null check(remaining between 0 and sessions),
 created_at timestamptz not null default now(), unique(business_id,issue_request),unique(id,business_id),
 foreign key(client_id,business_id) references public.clients(id,business_id) on delete cascade,
 foreign key(service_id,business_id) references public.services(id,business_id)
);
create index if not exists packages_client on private.session_packages(business_id,client_id);
create table if not exists private.session_debits(
 business_id uuid not null, package_id uuid not null, appointment_id uuid primary key,
 request_id uuid not null, starts_at timestamptz not null, debited_at timestamptz not null default now(), credited_at timestamptz,
 unique(business_id,request_id),
 foreign key(package_id,business_id) references private.session_packages(id,business_id) on delete cascade,
 foreign key(appointment_id,business_id) references public.appointments(id,business_id) on delete cascade
);
revoke all on private.session_packages,private.session_debits from public,anon,authenticated;
create or replace function public.package_issue(p_business_id uuid,p_client_id uuid,p_service_id uuid,p_title text,p_sessions int,p_request_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare pkg private.session_packages;
begin
 if not public.has_business_role(p_business_id,array['owner','admin']::public.business_member_role[]) then
  raise exception 'forbidden' using errcode='42501';end if;
 insert into private.session_packages(business_id,client_id,service_id,title,sessions,remaining,issue_request)
 values(p_business_id,p_client_id,p_service_id,btrim(p_title),p_sessions,p_sessions,p_request_id)
 on conflict(business_id,issue_request) do nothing;
 select * into strict pkg from private.session_packages where business_id=p_business_id and issue_request=p_request_id;
 if (pkg.client_id,pkg.service_id,pkg.title,pkg.sessions) is distinct from (p_client_id,p_service_id,btrim(p_title),p_sessions)
  then raise exception 'idempotency_conflict';end if;
 return pkg.id;
end;$$;
create or replace function public.package_list(p_business_id uuid,p_client_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not public.has_business_role(p_business_id,array['owner','admin']::public.business_member_role[]) then
  raise exception 'forbidden' using errcode='42501';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'serviceId',service_id,'title',title,
  'sessions',sessions,'remaining',remaining) order by created_at,id),'[]') from private.session_packages
  where business_id=p_business_id and client_id=p_client_id);
end;$$;
create or replace function public.package_book(p_business_id uuid,p_package_id uuid,p_starts_at timestamptz,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare pkg private.session_packages; debit private.session_debits; booking record;
begin
 if not public.has_business_role(p_business_id,array['owner','admin']::public.business_member_role[]) then
  raise exception 'forbidden' using errcode='42501';end if;
 perform private.lock_business_schedule(p_business_id);
 select * into pkg from private.session_packages where id=p_package_id and business_id=p_business_id for update;
 if not found then raise exception 'not_found';end if;
 select * into debit from private.session_debits where business_id=p_business_id and request_id=p_request_id;
 if found then
  if (debit.package_id,debit.starts_at) is distinct from (p_package_id,p_starts_at) then raise exception 'idempotency_conflict';end if;
  return jsonb_build_object('appointmentId',debit.appointment_id,'remaining',pkg.remaining,'replayed',true);
 end if;
 update private.session_packages set remaining=remaining-1 where id=p_package_id and remaining>0 returning * into pkg;
 if not found then raise exception 'package_exhausted';end if;
 select * into strict booking from public.agenda_create_appointment(p_business_id,pkg.service_id,p_starts_at,
  p_client_id=>pkg.client_id,p_request_id=>p_request_id);
 if not booking.created then raise exception 'idempotency_conflict';end if;
 insert into private.session_debits(business_id,package_id,appointment_id,request_id,starts_at)
  values(p_business_id,p_package_id,booking.appointment_id,p_request_id,p_starts_at);
 return jsonb_build_object('appointmentId',booking.appointment_id,'remaining',pkg.remaining,'replayed',false);
end;$$;
create or replace function private.package_cancel()
returns trigger language plpgsql security definer set search_path='' as $$
declare pkg uuid;
begin
 if (old.client_id,old.service_id) is distinct from (new.client_id,new.service_id) and
   exists(select from private.session_debits where appointment_id=old.id and credited_at is null)
 then raise exception 'package_assignment_locked';end if;
 if old.status<>'cancelled' and new.status='cancelled' and now()<old.starts_at
   and now()<=old.starts_at-make_interval(mins=>coalesce((old.policy_snapshot->>'cancellationLeadMinutes')::int,0)) then
  update private.session_debits set credited_at=now() where appointment_id=old.id and credited_at is null returning package_id into pkg;
  if found then update private.session_packages set remaining=remaining+1 where id=pkg;end if;
 end if;
 return new;
end;$$;
revoke all on function private.package_cancel() from public;
create or replace trigger package_credit after update of status,client_id,service_id on public.appointments
 for each row execute function private.package_cancel();

revoke all on function public.service_processing(uuid,uuid,jsonb),public.package_issue(uuid,uuid,uuid,text,int,uuid),
 public.package_list(uuid,uuid),public.package_book(uuid,uuid,timestamptz,uuid) from public,anon,authenticated;
grant execute on function public.service_processing(uuid,uuid,jsonb),public.package_issue(uuid,uuid,uuid,text,int,uuid),
 public.package_list(uuid,uuid),public.package_book(uuid,uuid,timestamptz,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
