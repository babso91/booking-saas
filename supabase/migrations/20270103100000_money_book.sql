begin;
-- Her money, seen by the owner alone: what customers paid (online or on the
-- spot), what is still to confirm, and what she spent. Not an accounting
-- document. What was received is only ever added to: a mistake is corrected by
-- a second line that points at the first, never by a change or a deletion.

-- When she first opened it: older visits are not asked about.
create table if not exists private.money_books(
 business_id uuid primary key references public.businesses on delete cascade,
 opened_at timestamptz not null default now()
);
create table if not exists private.money_received(
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses on delete cascade,
 request_id uuid not null,
 -- settled: nothing to receive (offered, or a gift card counted when sold).
 kind text not null check(kind in ('received','returned','settled')),
 amount integer not null check(amount between 1 and 99999999),
 currency text not null check(currency ~ '^[A-Z]{3}$'),
 method text not null check(method in ('cash','card','transfer','cheque','other','gift_card','offered')),
 -- What it was for, outside a visit. A fixed list: a line can never be
 -- changed, so it must never hold a name (right to erasure).
 label text check(label in ('service','product','tip','other')),
 appointment_id uuid,
 day date not null,
 recorded_at timestamptz not null default clock_timestamp(),
 -- No reference: removing an account must not rewrite a line.
 recorded_by uuid not null,
 corrects uuid unique,
 -- Numbered and chained per business: a line changed or missing shows.
 number integer not null, chain text not null, unique(business_id,number),
 check((kind='settled')=(method in ('gift_card','offered'))),
 check(kind<>'settled' or appointment_id is not null),
 unique(business_id,request_id), unique(id,business_id),
 foreign key(corrects,business_id) references private.money_received(id,business_id),
 foreign key(appointment_id,business_id) references public.appointments(id,business_id)
);
create index if not exists money_received_day on private.money_received(business_id,day);
create index if not exists money_received_visit on private.money_received(appointment_id) where appointment_id is not null;
create table if not exists private.money_spent(
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses on delete cascade,
 request_id uuid not null,
 label text not null check(length(label) between 1 and 80),
 amount integer not null check(amount between 1 and 99999999),
 currency text not null check(currency ~ '^[A-Z]{3}$'),
 day date not null,
 monthly boolean not null default false,
 ends_on date check(ends_on is null or monthly),
 created_at timestamptz not null default now(),
 unique(business_id,request_id)
);
create index if not exists money_spent_day on private.money_spent(business_id,day);
revoke all on private.money_books,private.money_received,private.money_spent from public,anon,authenticated;

create or replace function private.money_received_kept()
returns trigger language plpgsql set search_path='' as $$
begin
 -- Only the closing of the whole business takes its lines with it.
 if tg_op='DELETE' and not exists(select from public.businesses where id=old.business_id) then return old;end if;
 raise exception 'money_received_is_append_only';
end;$$;
revoke all on function private.money_received_kept() from public;
create or replace function private.money_chain(r private.money_received,p_before text)
returns text language sql immutable set search_path='' as $$
 select encode(sha256(convert_to(jsonb_build_array(p_before,r.number,r.id,r.business_id,r.request_id,r.kind,r.amount,
  r.currency,r.method,r.label,r.appointment_id,r.day,extract(epoch from r.recorded_at),r.recorded_by,r.corrects)::text,'UTF8')),'hex')
$$;
revoke all on function private.money_chain(private.money_received,text) from public;
create or replace function private.money_received_number()
returns trigger language plpgsql set search_path='' as $$
declare last private.money_received;
begin
 -- One line at a time per business: her book is the lock.
 perform from private.money_books where business_id=new.business_id for update;
 select * into last from private.money_received where business_id=new.business_id order by number desc limit 1;
 new.recorded_at:=clock_timestamp();
 new.number:=coalesce(last.number,0)+1;
 new.chain:=private.money_chain(new,last.chain);
 return new;
end;$$;
revoke all on function private.money_received_number() from public;
create or replace trigger money_received_number before insert on private.money_received
 for each row execute function private.money_received_number();
create or replace trigger money_received_kept before update or delete on private.money_received
 for each row execute function private.money_received_kept();

create or replace function private.assert_money_access(p_business_id uuid)
returns void language plpgsql stable security definer set search_path='' as $$
begin
 if not public.has_business_role(p_business_id,array['owner']::public.business_member_role[]) then
  raise exception 'forbidden' using errcode='42501';end if;
end;$$;
revoke all on function private.assert_money_access(uuid) from public;

-- Every line of money in, whoever wrote it: her, or the payment provider's
-- signed answer. A test payment is listed (live=false), never counted.
create or replace function private.money_in(p_business_id uuid,p_timezone text)
returns table(id uuid,source text,kind text,amount int,currency text,method text,label text,
 appointment_id uuid,day date,at timestamptz,live boolean,corrected boolean)
language sql stable security definer set search_path='' as $$
 select r.id,'manual',r.kind,r.amount,r.currency,r.method,r.label,r.appointment_id,r.day,r.recorded_at,true,
  exists(select from private.money_received c where c.corrects=r.id)
 from private.money_received r where r.business_id=p_business_id and r.corrects is null
 union all
 select c.id,'online','received',c.amount,'EUR','online',c.rule->>'label',c.appointment_id,
  (c.paid_at at time zone p_timezone)::date,c.paid_at,c.livemode is true,false
 from private.client_checkouts c
 where c.business_id=p_business_id and c.state='confirmed' and c.rule->>'mode'='deposit' and c.paid_at is not null
 union all
 select c.id,'online','received',c.amount,'EUR','online','fee',c.appointment_id,
  (c.first_attempt at time zone p_timezone)::date,c.first_attempt,c.livemode is true,false
 from private.client_checkouts c
 where c.business_id=p_business_id and c.state='confirmed' and c.rule->>'mode'='card_hold' and c.fee_state='paid'
$$;
revoke all on function private.money_in(uuid,text) from public;

-- What a visit still owes: its agreed price, less what was already paid.
create or replace function private.money_due(p_business_id uuid,p_appointment_id uuid default null)
returns table(appointment_id uuid,total int,deposit int,due int)
language sql stable security definer set search_path='' as $$
 select a.id,t.total,t.deposit,greatest(0,t.total-t.deposit-t.settled)::int
 from public.appointments a
 cross join lateral(select a.price_cents_snapshot+a.travel_fee_cents_snapshot as total,
  coalesce((select sum(c.amount) from private.client_checkouts c where c.appointment_id=a.id
   and c.state='confirmed' and c.rule->>'mode'='deposit' and c.livemode is true),0)::int as deposit,
  coalesce((select sum(r.amount) from private.money_received r where r.appointment_id=a.id
   and r.kind<>'returned' and r.corrects is null
   and not exists(select from private.money_received x where x.corrects=r.id)),0)::int as settled) t
 where a.business_id=p_business_id and (p_appointment_id is null or a.id=p_appointment_id)
  and (a.status='completed' or (a.status='confirmed' and a.ends_at<=now()))
  and not exists(select from private.session_debits d where d.appointment_id=a.id and d.credited_at is null)
$$;
revoke all on function private.money_due(uuid,uuid) from public;

create or replace function public.money_book(p_business_id uuid,p_month date default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare tz text; cur text; today date; m date; opened timestamptz; result jsonb;
begin
 perform private.assert_money_access(p_business_id);
 insert into private.money_books(business_id) values(p_business_id) on conflict do nothing;
 select b.timezone,coalesce(s.currency,'EUR'),k.opened_at into strict tz,cur,opened
 from public.businesses b join private.money_books k on k.business_id=b.id
 left join public.business_settings s on s.business_id=b.id where b.id=p_business_id;
 today:=(now() at time zone tz)::date;
 m:=date_trunc('month',coalesce(p_month,today)::timestamp)::date;
 if m>today or m<date '2020-01-01' then raise exception 'invalid_input' using errcode='22023',hint='month';end if;
 with money as materialized(
  select * from private.money_in(p_business_id,tz) i where i.currency=cur
 ), spent as materialized(
  select x.id,x.label,x.amount,x.monthly,x.ends_on,(x.day+make_interval(months=>n))::date as day
  from private.money_spent x cross join lateral generate_series(0,case when x.monthly then
   ((extract(year from today)-extract(year from x.day))*12+extract(month from today)-extract(month from x.day))::int
   else 0 end) n
  where x.business_id=p_business_id and x.currency=cur
   and (x.day+make_interval(months=>n))::date<=least(today,coalesce(x.ends_on,today))
 ), counted as(
  select day,case kind when 'received' then amount else -amount end as amount from money
  where live and not corrected and kind<>'settled'
 ), due as materialized(
  select d.*,a.starts_at,a.status,a.service_name_snapshot as service,
   nullif(btrim(concat_ws(' ',a.client_first_name_snapshot,a.client_last_name_snapshot)),'') as client
  from private.money_due(p_business_id) d join public.appointments a on a.id=d.appointment_id
  where d.due>0 and a.currency=cur
   and a.starts_at>=(((opened at time zone tz)::date)::timestamp at time zone tz)
 ), fees as(
  -- A card kept, and a fee its owner decides on: hers to ask while recent.
  select c.appointment_id,a.starts_at,a.status,c.amount,a.service_name_snapshot as service,
   nullif(btrim(concat_ws(' ',a.client_first_name_snapshot,a.client_last_name_snapshot)),'') as client,
   case when c.fee_state='review' then 'review'
    when c.fee_state='charging' or c.manual_requested_at is not null or (c.rule->>'automatic')::boolean then 'asked'
    else 'ask' end as state
  from private.client_checkouts c join public.appointments a on a.id=c.appointment_id
  where c.business_id=p_business_id and a.currency=cur and c.fee_state is distinct from 'paid'
   and private.connect_fee_due(c,a) between now()-interval '30 days' and now()
  order by a.starts_at desc limit 50
 )
 select jsonb_build_object('today',today,'month',m,'opened',(opened at time zone tz)::date,'currency',cur,
  'todayReceived',(select coalesce(sum(amount),0) from counted where day=today),
  'received',(select coalesce(sum(amount),0) from counted where day>=m and day<m+interval '1 month'),
  'spent',(select coalesce(sum(amount),0) from spent where day>=m and day<m+interval '1 month'),
  'dueCount',(select count(*) from due),'dueTotal',(select coalesce(sum(due),0) from due),
  'due',(select coalesce(jsonb_agg(jsonb_build_object('appointmentId',appointment_id,'client',client,
    'service',service,'startsAt',to_char(starts_at at time zone tz,'YYYY-MM-DD"T"HH24:MI'),
    'total',total,'deposit',deposit,'due',due,'done',status='completed') order by starts_at desc),'[]')
   from (select * from due order by starts_at desc limit 100) q),
  'fees',(select coalesce(jsonb_agg(jsonb_build_object('appointmentId',appointment_id,'client',client,
    'service',service,'startsAt',to_char(starts_at at time zone tz,'YYYY-MM-DD"T"HH24:MI'),'amount',amount,
    'absent',status='no_show','state',state) order by starts_at desc),'[]') from fees),
  'lines',(select coalesce(jsonb_agg(l.line order by l.day desc,l.at desc nulls last,l.id),'[]') from(
    select i.day,i.at,i.id,jsonb_build_object('id',i.id,'source',i.source,'kind',i.kind,'amount',i.amount,
     'method',i.method,'label',i.label,'day',i.day,'live',i.live,'corrected',i.corrected,
     'client',nullif(btrim(concat_ws(' ',a.client_first_name_snapshot,a.client_last_name_snapshot)),''),
     'service',a.service_name_snapshot) as line
    from money i left join public.appointments a on a.id=i.appointment_id and a.business_id=p_business_id
    where i.day>=m and i.day<m+interval '1 month'
    union all
    select s.day,null,s.id,jsonb_build_object('id',s.id,'source','spent','kind','spent','amount',s.amount,
     'label',s.label,'day',s.day,'monthly',s.monthly,'endsOn',s.ends_on) from spent s
    where s.day>=m and s.day<m+interval '1 month') l),
  'months',(select jsonb_agg(jsonb_build_object('month',f.day::date,
    'received',(select coalesce(sum(c.amount),0) from counted c where c.day>=f.day and c.day<f.day+interval '1 month'),
    'spent',(select coalesce(sum(s.amount),0) from spent s where s.day>=f.day and s.day<f.day+interval '1 month'))
    order by f.day) from generate_series(date_trunc('month',today::timestamp)-interval '5 months',
     date_trunc('month',today::timestamp),interval '1 month') f(day))) into result;
 return result;
end;$$;

-- p_due is what her screen showed: two phones cannot confirm the same visit
-- twice. A visit that is over but not closed is closed with its payment.
create or replace function public.money_receive(p_business_id uuid,p_request_id uuid,p_kind text,p_amount int,
 p_method text,p_appointment_id uuid default null,p_due int default null,p_label text default null,p_day date default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_label text:=p_label; tz text; cur text; today date; on_day date;
 a public.appointments; was private.money_received; owed int; result uuid;
begin
 perform private.assert_money_access(p_business_id);
 insert into private.money_books(business_id) values(p_business_id) on conflict do nothing;
 select b.timezone,coalesce(s.currency,'EUR') into strict tz,cur from public.businesses b
  left join public.business_settings s on s.business_id=b.id where b.id=p_business_id;
 today:=(now() at time zone tz)::date;
 if p_appointment_id is not null then
  select * into a from public.appointments where id=p_appointment_id and business_id=p_business_id for update;
  if not found then raise exception 'appointment_not_found' using errcode='P0002';end if;
  cur:=a.currency;
 end if;
 on_day:=coalesce(p_day,(a.starts_at at time zone tz)::date,today);
 if on_day>today or on_day<today-366 then raise exception 'invalid_input' using errcode='22023',hint='day';end if;
 -- One line at a time: a request sent twice at once finds its own line.
 perform from private.money_books where business_id=p_business_id for update;
 select * into was from private.money_received where business_id=p_business_id and request_id=p_request_id;
 if found then
  if (was.kind,was.amount,was.method,was.appointment_id,was.label) is distinct from
   (p_kind,p_amount,p_method,p_appointment_id,v_label)
   -- Without a day, "today" may have changed since: midnight is no conflict.
   or (p_day is not null and was.day is distinct from p_day) then raise exception 'idempotency_conflict';end if;
  return was.id;
 end if;
 if p_appointment_id is not null and p_kind<>'returned' then
  if a.status='confirmed' and a.ends_at<=now() then
   perform public.agenda_set_appointment_status(p_business_id,a.id,a.version,'completed');
  elsif a.status<>'completed' then raise exception 'invalid_status_transition' using hint='status';end if;
  select d.due into owed from private.money_due(p_business_id,a.id) d;
  if owed is null or owed=0 or owed is distinct from p_due then raise exception 'stale_payment';end if;
  if p_kind='settled' and p_amount>owed then raise exception 'invalid_input' using errcode='22023',hint='amount';end if;
 end if;
 insert into private.money_received(business_id,request_id,kind,amount,currency,method,label,appointment_id,day,recorded_by)
 values(p_business_id,p_request_id,p_kind,p_amount,cur,p_method,v_label,p_appointment_id,on_day,(select auth.uid()))
 returning id into result;
 return result;
end;$$;

create or replace function public.money_correct(p_business_id uuid,p_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform private.assert_money_access(p_business_id);
 insert into private.money_received(business_id,request_id,kind,amount,currency,method,label,appointment_id,day,recorded_by,corrects)
 select business_id,gen_random_uuid(),kind,amount,currency,method,label,appointment_id,day,(select auth.uid()),id
 from private.money_received where id=p_id and business_id=p_business_id and corrects is null
 on conflict(corrects) do nothing;
 return exists(select from private.money_received where corrects=p_id and business_id=p_business_id);
end;$$;

create or replace function public.money_spend(p_business_id uuid,p_request_id uuid,p_label text,p_amount int,
 p_day date default null,p_monthly boolean default false)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_label text:=private.optional_text(p_label,80,'label'); today date; cur text; was private.money_spent;
begin
 perform private.assert_money_access(p_business_id);
 select (now() at time zone b.timezone)::date,coalesce(s.currency,'EUR') into strict today,cur from public.businesses b
  left join public.business_settings s on s.business_id=b.id where b.id=p_business_id;
 if v_label is null then raise exception 'invalid_input' using errcode='22023',hint='label';end if;
 if coalesce(p_day,today)>today or p_day<today-366 then raise exception 'invalid_input' using errcode='22023',hint='day';end if;
 insert into private.money_spent(business_id,request_id,label,amount,currency,day,monthly)
 values(p_business_id,p_request_id,v_label,p_amount,cur,coalesce(p_day,today),p_monthly)
 on conflict(business_id,request_id) do nothing;
 select * into strict was from private.money_spent where business_id=p_business_id and request_id=p_request_id;
 if (was.label,was.amount,was.monthly) is distinct from (v_label,p_amount,p_monthly) then
  raise exception 'idempotency_conflict';end if;
 return was.id;
end;$$;

-- A monthly expense stops from tomorrow on; any expense can be taken off.
create or replace function public.money_spend_end(p_business_id uuid,p_id uuid,p_remove boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform private.assert_money_access(p_business_id);
 if p_remove then delete from private.money_spent where id=p_id and business_id=p_business_id;
 else update private.money_spent x set ends_on=(now() at time zone b.timezone)::date from public.businesses b
  where x.id=p_id and x.business_id=p_business_id and x.monthly and x.ends_on is null and b.id=p_business_id;end if;
 return found;
end;$$;

revoke all on function public.money_book(uuid,date),
 public.money_receive(uuid,uuid,text,int,text,uuid,int,text,date),public.money_correct(uuid,uuid),
 public.money_spend(uuid,uuid,text,int,date,boolean),public.money_spend_end(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.money_book(uuid,date),
 public.money_receive(uuid,uuid,text,int,text,uuid,int,text,date),public.money_correct(uuid,uuid),
 public.money_spend(uuid,uuid,text,int,date,boolean),public.money_spend_end(uuid,uuid,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
