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
  -- Read and lock each recipient before inserting the foreign key. If a
  -- concurrent removal commits first, that membership is no longer selected.
  for key share of m;
  return new;
end;
$$;
