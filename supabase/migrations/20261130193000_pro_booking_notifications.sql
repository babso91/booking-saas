-- One notification per recipient and committed public booking.
create table public.pro_booking_notifications (
  membership_id uuid not null references public.business_members(id) on delete cascade,
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  read_at timestamptz,
  primary key (membership_id, appointment_id)
);

create index pro_booking_notifications_recent_idx on public.pro_booking_notifications
  (membership_id, created_at desc, appointment_id desc);
create index pro_booking_notifications_unread_idx on public.pro_booking_notifications
  (membership_id, created_at desc, appointment_id desc) where read_at is null;
create index pro_booking_notifications_appointment_idx on public.pro_booking_notifications
  (appointment_id);

alter table public.pro_booking_notifications enable row level security;
revoke all on public.pro_booking_notifications from public, anon, authenticated;
grant select, update (read_at) on public.pro_booking_notifications to authenticated;

-- A member only sees her own inbox and appointments still visible in her
-- agenda, including after a reassignment or change of role.
create policy "Read own booking notifications" on public.pro_booking_notifications
for select to authenticated using (
  exists (
    select 1 from public.business_members m
    where m.id = membership_id and m.user_id = (select auth.uid())
  ) and exists (
    select 1 from public.appointments a where a.id = appointment_id
  )
);

create policy "Acknowledge own booking notifications" on public.pro_booking_notifications
for update to authenticated using (
  exists (
    select 1 from public.business_members m
    where m.id = membership_id and m.user_id = (select auth.uid())
  ) and exists (
    select 1 from public.appointments a where a.id = appointment_id
  )
) with check (read_at is not null);

create function private.record_pro_booking_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.pro_booking_notifications (membership_id, appointment_id)
  select m.id, new.id
  from public.business_members m
  where m.business_id = new.business_id
    and (m.role in ('owner', 'admin') or exists (
      select 1 from public.staff_members s
      where s.id = new.staff_id and s.user_id = m.user_id
    ));
  return new;
end;
$$;

revoke all on function private.record_pro_booking_notification() from public, anon, authenticated;

-- Public bookings have no creator. The existing agenda uses that same
-- distinction. Updates and idempotent retries do not insert a new row.
create trigger appointments_record_pro_booking_notification
after insert on public.appointments
for each row when (new.created_by is null and new.status = 'confirmed')
execute function private.record_pro_booking_notification();

-- Use the establishment's time zone without widening the agenda rights
-- that gate the general business_time RPC.
create function public.pro_booking_notification_feed(p_membership_id uuid)
returns table (
  appointment_id uuid,
  service text,
  starts_at text,
  created_at text,
  is_read boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select a.id,
         a.service_name_snapshot,
         pg_catalog.to_char(a.starts_at at time zone b.timezone, 'YYYY-MM-DD"T"HH24:MI'),
         pg_catalog.to_char(n.created_at at time zone b.timezone, 'YYYY-MM-DD"T"HH24:MI'),
         n.read_at is not null
  from public.pro_booking_notifications n
  join public.appointments a on a.id = n.appointment_id
  join public.businesses b on b.id = a.business_id
  where n.membership_id = p_membership_id
  order by (n.read_at is not null), n.created_at desc, n.appointment_id desc
  limit 30;
$$;

revoke all on function public.pro_booking_notification_feed(uuid) from public, anon;
grant execute on function public.pro_booking_notification_feed(uuid) to authenticated;
