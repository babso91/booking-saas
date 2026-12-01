create or replace function private.record_pro_booking_notification()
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
    ))
  -- A recipient being removed is skipped, never waited for: waiting could
  -- deadlock with her account's deletion (member, then staff profile) and
  -- lose the booking.
  for key share of m skip locked;
  return new;
end;
$$;
