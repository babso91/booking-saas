begin;
-- Who cancels decides what was paid online:
--  * the professional: everything goes back;
--  * the customer, in time: keep_on_time % of it is kept (a deposit: 100 unless
--    chosen otherwise; the whole price: always 0);
--  * the customer, too late or absent: keep_late % is kept (a deposit: 100;
--    the whole price: chosen by the professional, never guessed).
-- "In time" is the cancellation delay the customer already sees, frozen with
-- the appointment; 24 h when none was set. Moving the visit does not extend it.

alter table private.client_payment_rules add column if not exists keep_on_time int not null default 100
 check(keep_on_time between 0 and 100);
alter table private.client_payment_rules add column if not exists keep_late int not null default 100
 check(keep_late between 0 and 100);
alter table private.client_payment_rules drop constraint if exists client_payment_rules_keep;
update private.client_payment_rules set keep_on_time=0,revision=gen_random_uuid() where label='total' and keep_on_time<>0;
alter table private.client_payment_rules add constraint client_payment_rules_keep
 check(case label when 'total' then keep_on_time=0 else keep_late=100 end);

create or replace function private.connect_rule_json(r private.client_payment_rules)
returns jsonb language sql immutable set search_path='' as $$
 select case when r.mode is null then '{"mode":"none"}'::jsonb else
 jsonb_build_object('mode',r.mode,'label',r.label,'unit',r.unit,'value',r.value,
 'delayDays',r.delay_days,'automatic',r.automatic,'revision',r.revision)
 ||case when r.balance_online then '{"balanceOnline":true}'::jsonb else '{}'::jsonb end
 ||case when r.mode='deposit' then jsonb_build_object('keepOnTime',r.keep_on_time,'keepLate',r.keep_late)
  else '{}'::jsonb end end
$$;

create or replace function private.cancel_lead(p_minutes int)
returns int language sql immutable set search_path='' as $$ select coalesce(p_minutes,1440) $$;
revoke all on function private.cancel_lead(int) from public;

create or replace function public.client_payment_policy(p_slug text,p_service_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select private.connect_rule_json(r)||case when r.mode='deposit'
  then jsonb_build_object('cancelLeadMinutes',private.cancel_lead(st.cancellation_lead_minutes)) else '{}'::jsonb end
 from public.services s
 left join public.business_settings st on st.business_id=s.business_id
 left join private.client_payment_rules r on r.service_id=s.id and r.business_id=s.business_id
 where s.id=p_service_id and s.business_id=private.business_id_by_slug(p_slug)
 and private.service_publicly_bookable(s.business_id,s.id)
$$;

-- The delay is part of the terms read before paying: changed, they are read
-- again, like a changed rule.
create or replace function private.cancel_lead_changed()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 update private.client_payment_rules set revision=gen_random_uuid() where business_id=new.business_id and mode='deposit';
 return null;
end;$$;
revoke all on function private.cancel_lead_changed() from public;
create or replace trigger cancel_lead_changed after update of cancellation_lead_minutes on public.business_settings
 for each row when(old.cancellation_lead_minutes is distinct from new.cancellation_lead_minutes)
 execute function private.cancel_lead_changed();

create or replace function public.client_payment_rule(p_business_id uuid,p_service_id uuid,p_rule jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r private.client_payment_rules; whole boolean:=p_rule->>'label'='total';
begin
 if not public.has_business_role(p_business_id,array['owner']::public.business_member_role[]) then
  raise exception 'forbidden' using errcode='42501'; end if;
 if p_rule is not null then
  perform private.lock_business_schedule(p_business_id);
  if p_rule->>'mode'='none' then
   delete from private.client_payment_rules where service_id=p_service_id and business_id=p_business_id;
  else
   if not exists(select from private.connect_accounts where business_id=p_business_id and ready)
    then raise exception 'connect_unavailable';end if;
   if p_rule->>'unit'='cents' and (p_rule->>'value')::int<50 or (whole and p_rule->>'keepLate' is null) then
    raise exception 'invalid_input' using errcode='22023';end if;
   insert into private.client_payment_rules as was(business_id,service_id,mode,label,unit,value,delay_days,automatic,
    balance_online,keep_on_time,keep_late)
   values(p_business_id,p_service_id,p_rule->>'mode',p_rule->>'label',p_rule->>'unit',(p_rule->>'value')::int,
    coalesce((p_rule->>'delayDays')::int,0),coalesce((p_rule->>'automatic')::boolean,false),
    coalesce((p_rule->>'balanceOnline')::boolean,false),
    coalesce((p_rule->>'keepOnTime')::int,case when whole then 0 else 100 end),
    coalesce((p_rule->>'keepLate')::int,100))
   on conflict(service_id) do update set
    -- The same terms saved again keep their revision: whoever is paying
    -- right now agreed to exactly these.
    revision=case when (was.mode,was.label,was.unit,was.value,was.delay_days,was.automatic,was.balance_online,was.keep_on_time,was.keep_late)
     =(excluded.mode,excluded.label,excluded.unit,excluded.value,excluded.delay_days,excluded.automatic,excluded.balance_online,excluded.keep_on_time,excluded.keep_late)
     then was.revision else gen_random_uuid() end,
    mode=excluded.mode,label=excluded.label,unit=excluded.unit,value=excluded.value,
    delay_days=excluded.delay_days,automatic=excluded.automatic,balance_online=excluded.balance_online,
    keep_on_time=excluded.keep_on_time,keep_late=excluded.keep_late
   where was.business_id=excluded.business_id;
   if not found then raise exception 'forbidden' using errcode='42501';end if;
  end if;
 end if;
 select * into r from private.client_payment_rules where business_id=p_business_id and service_id=p_service_id;
 return private.connect_rule_json(r);
end;$$;

-- "It is my customer who cancels", said by the professional (a call, a text).
-- The customer's own cancellations are already in hub_appointment_changes.
create table if not exists private.client_cancellations(
 appointment_id uuid primary key,
 business_id uuid not null references public.businesses on delete cascade,
 -- No reference: removing an account must not rewrite who said it.
 recorded_by uuid not null, recorded_at timestamptz not null default now(),
 foreign key(appointment_id,business_id) references public.appointments(id,business_id) on delete cascade
);
create index if not exists client_cancellations_business on private.client_cancellations(business_id);
revoke all on private.client_cancellations from public,anon,authenticated;

-- refund_amount null: all of it. refund_after, fee_after: an absence can be a
-- mistaken tap, a day is left to take it back before money moves by itself.
alter table private.client_checkouts add column if not exists refund_amount int
 check(refund_amount between 1 and amount),add column if not exists refund_after timestamptz,
 add column if not exists refunded_at timestamptz,add column if not exists fee_after timestamptz;
alter table private.client_balance_payments add column if not exists refund_after timestamptz,
 add column if not exists refunded_at timestamptz;
create index if not exists client_checkout_contact on private.client_checkouts(expires_at) where state='expired' and booking is not null;
-- Null: on the card, by Stripe. Otherwise handed over by the professional.
alter table private.client_checkouts add column if not exists refund_method text
 check(refund_method in ('cash','transfer'));
alter table private.client_balance_payments add column if not exists refund_method text
 check(refund_method in ('cash','transfer'));

-- The date the delay is counted from. A customer who moves her own visit does
-- not win a new delay: the earliest date of her latest moves counts. Moved by
-- the professional since, it starts again from there.
create or replace function private.delay_date(a public.appointments)
returns timestamptz language sql stable set search_path='' as $$
 with recursive moved(at,version) as (
  select a.starts_at,a.version+1
  union all
  select h.from_starts_at,h.version_after from moved m
  cross join lateral(select from_starts_at,to_starts_at,version_after from private.hub_appointment_changes
   where appointment_id=a.id and business_id=a.business_id and kind='reschedule' and version_after<m.version
   order by version_after desc limit 1) h
  where h.to_starts_at=m.at)
 select min(at) from moved
$$;
revoke all on function private.delay_date(public.appointments) from public;

-- What goes back if the customer cancels at that moment, or does not come.
-- Rules agreed before this existed said nothing goes back by itself.
create or replace function private.customer_refund(p_rule jsonb,p_amount int,p_visit public.appointments,p_at timestamptz)
returns int language sql stable set search_path='' as $$
 select p_amount-round(p_amount::numeric*coalesce((p_rule->>case when p_at is not null and p_at<=private.delay_date(p_visit)
  -make_interval(mins=>private.cancel_lead((p_visit.policy_snapshot->>'cancellationLeadMinutes')::int))
  then 'keepOnTime' else 'keepLate' end)::int,100)/100)::int
$$;
revoke all on function private.customer_refund(jsonb,int,public.appointments,timestamptz) from public;

create or replace function private.refund_visit()
returns trigger language plpgsql security definer set search_path='' as $$
declare v public.appointments; cancelled_at timestamptz; back int; c private.client_checkouts;
begin
 -- As it stands at the end of the transaction.
 select * into v from public.appointments where id=new.id;
 if not found then return null;end if;
 -- A fee asked for an absence taken back is not asked for the next one.
 update private.client_checkouts set manual_requested_at=null,fee_after=case when v.status='no_show' then now()+interval '24 hours' end
  where appointment_id=v.id and rule->>'mode'='card_hold' and fee_state is null;
 if v.status in ('confirmed','completed') then
  -- She came after all: what had not left yet stays.
  update private.client_checkouts set state='confirmed',refund_amount=null,refund_after=null
   where appointment_id=v.id and state='refund_due' and fee_state is null and refund_after is not null;
  update private.client_balance_payments set state='paid',refund_after=null
   where appointment_id=v.id and state='refund_due' and refund_after is not null;
  return null;
 end if;
 -- The rest pays for a visit: without it, it is never kept.
 update private.client_balance_payments set state='refund_due',
  refund_after=case when v.status='no_show' then now()+interval '24 hours' end
  where appointment_id=v.id and state='paid';
 select * into c from private.client_checkouts where appointment_id=v.id and state='confirmed'
  and rule->>'mode'='deposit' and paid_at is not null and intent is not null for update;
 if not found then return null;end if;
 if v.status='no_show' then back:=private.customer_refund(c.rule,c.amount,v,null);
 else
  select min(at) into cancelled_at from(
   select recorded_at as at from private.client_cancellations where appointment_id=v.id
   union all select occurred_at from private.hub_appointment_changes where appointment_id=v.id
    and business_id=v.business_id and kind='cancel') w;
  back:=case when cancelled_at is null then c.amount else private.customer_refund(c.rule,c.amount,v,cancelled_at) end;
 end if;
 if back>0 then update private.client_checkouts set state='refund_due',refund_amount=back,
  refund_after=case when v.status='no_show' then now()+interval '24 hours' end where id=c.id;end if;
 return null;
end;$$;
revoke all on function private.refund_visit() from public;
-- At the end of the transaction: who cancelled is written after the status.
-- Whatever cancels (the agenda, a closure, an erased client) goes through it.
drop trigger if exists refund_cancelled_visit on public.appointments;
drop function if exists private.refund_cancelled_visit();
drop trigger if exists refund_visit on public.appointments;
create constraint trigger refund_visit after update of status on public.appointments
 deferrable initially deferred for each row when(new.status is distinct from old.status)
 execute function private.refund_visit();

create or replace function public.agenda_cancel_for_client(p_business_id uuid,p_appointment_id uuid,p_expected_version int,p_reason text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare was public.appointment_status;
begin
 select status into was from public.appointments where id=p_appointment_id and business_id=p_business_id for update;
 -- Decides who may cancel, and refuses a stale screen.
 perform public.agenda_set_appointment_status(p_business_id,p_appointment_id,p_expected_version,'cancelled',p_reason);
 if was='cancelled' then
  -- Already cancelled by the professional: never turned into the customer's.
  if not exists(select from private.client_cancellations where appointment_id=p_appointment_id)
   then raise exception 'stale_appointment';end if;
  return p_appointment_id;
 end if;
 insert into private.client_cancellations(appointment_id,business_id,recorded_by)
 values(p_appointment_id,p_business_id,(select auth.uid()));
 -- Said by the professional, not done by the customer: whatever the rule, a
 -- fee is then only charged when asked for.
 update private.client_checkouts set rule=rule||'{"automatic":false}'
  where appointment_id=p_appointment_id and rule->>'mode'='card_hold';
 return p_appointment_id;
end;$$;

-- A card kept: its fee holds only for the visit that was agreed.
create or replace function private.fee_agreed(c private.client_checkouts,a public.appointments)
returns boolean language sql stable set search_path='' as $$
 select c.state='confirmed' and c.rule->>'mode'='card_hold' and c.method is not null
  and a.id=c.appointment_id and a.business_id=c.business_id and a.service_id=c.service_id
  and a.price_cents_snapshot=c.total and a.client_id=c.bound_client
$$;
create or replace function private.fee_free_until(c private.client_checkouts,a public.appointments)
returns timestamptz language sql stable set search_path='' as $$
 select private.delay_date(a)-make_interval(hours=>24*(c.rule->>'delayDays')::int)
$$;
revoke all on function private.fee_agreed(private.client_checkouts,public.appointments),
 private.fee_free_until(private.client_checkouts,public.appointments) from public;

-- As in 20261221100000, and a late cancellation told to the professional.
create or replace function private.connect_fee_due(c private.client_checkouts, a public.appointments)
returns timestamptz language sql stable set search_path='' as $$
 select case when private.fee_agreed(c,a) then case
  when a.status='no_show' then a.starts_at+make_interval(hours=>24*(c.rule->>'delayDays')::int)
  when a.status='cancelled' then (select min(w.at) from(
   select h.occurred_at as at from private.hub_appointment_changes h where h.appointment_id=a.id
    and h.business_id=a.business_id and h.kind='cancel' and h.version_after=a.version
   union all select k.recorded_at from private.client_cancellations k where k.appointment_id=a.id) w
   where w.at>private.fee_free_until(c,a)) end end
$$;

-- As in 20261221100000, except: the terms agreed are recognised by their
-- revision, whatever fields a later version adds to them; and paid too late to
-- be booked, who to reach is kept until the money is back.
create or replace function public.client_checkout_confirm(p_id uuid,p_account text,p_event text,p_object jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare c private.client_checkouts; biz uuid; appt uuid; deposit boolean; actual uuid;
begin
 select business_id into biz from private.client_checkouts where id=p_id and account_id=p_account;
 if not found then return 'ignored';end if;
 perform private.lock_business_schedule(biz);
 select * into c from private.client_checkouts where id=p_id for update;
 deposit:=c.rule->>'mode'='deposit';
 if c.intent is null or c.intent is distinct from p_object->>'id'
  or p_object->>'status' is distinct from 'succeeded' or p_event is null
  or p_object#>>'{metadata,checkout}' is distinct from c.id::text
  or (deposit and (p_object->>'object' is distinct from 'payment_intent'
    or (p_object->>'amount')::int is distinct from c.amount
    or (p_object->>'amount_received')::int is distinct from c.amount
    or p_object->>'currency' is distinct from 'eur'
    or coalesce((p_object->>'application_fee_amount')::int,0)<>0))
  or (not deposit and (p_object->>'object' is distinct from 'setup_intent'
    or p_object->>'customer' is distinct from c.customer
    or p_object->>'usage' is distinct from 'off_session'
    or coalesce(p_object->>'payment_method','') !~ '^pm_[A-Za-z0-9]+$'))
 then return 'ignored';end if;
 if c.event_id is not null then return c.state;end if;
 select r.revision into actual from private.client_payment_rules r where r.service_id=c.service_id;
 if c.state='pending' and c.expires_at>clock_timestamp() and actual=(c.rule->>'revision')::uuid
    and exists(select from private.connect_accounts where business_id=biz and ready and account_id=p_account) then
  begin
   update private.client_checkouts set state='committing' where id=c.id;
   appt:=private.connect_book(c.booking,null);
   if not exists(select from public.appointments a where a.id=appt and a.business_id=biz
     and a.service_id=c.service_id and a.status='confirmed' and a.occupied_window=c.occupied
     and a.price_cents_snapshot=c.total and a.currency='EUR' and a.created_by is null)
     then raise exception 'quote_changed';end if;
   update private.public_booking_log set network_key=c.network_key
    where business_id=biz and network_key is null and created_at=now()
      and email_key=private.abuse_key('email:'||private.canonical_email(c.booking->>'email'));
  exception when sqlstate 'HP402' or sqlstate 'P0001' or sqlstate 'P0002' or sqlstate '22023' or exclusion_violation then
   appt:=null;
  end;
 end if;
 update private.client_checkouts set state=case when appt is not null then 'confirmed'
  when deposit then 'refund_due' else 'expired' end, appointment_id=appt,bound_client=(select client_id from public.appointments where id=appt),
  booking=case when appt is null and deposit then (select jsonb_object_agg(key,value) from jsonb_each(c.booking)
   where key in ('firstName','lastName','email','phone','startsAt')) end,event_id=p_event,
  livemode=case when jsonb_typeof(p_object->'livemode')='boolean' then (p_object->>'livemode')::boolean end,
  paid_at=case when deposit then now() end,
  method=case when not deposit and appt is not null then p_object->>'payment_method' end
 where id=c.id returning state into c.state;
 return c.state;
end;$$;

-- What was paid online for a visit, or the card kept for it, asked before
-- cancelling it; without a visit, the refunds on their way or stuck, for the owner.
create or replace function public.client_online_money(p_business_id uuid,p_appointment_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 -- refundIfCustomerCancels, refundIfAbsent: told before the choice is made.
 if not public.has_business_role(p_business_id,case when p_appointment_id is null
  then array['owner'] else array['owner','admin'] end::public.business_member_role[]) then
  raise exception 'forbidden' using errcode='42501';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'appointmentId',m.appointment_id,'label',m.label,
   'amount',m.amount,'live',m.live,'state',m.state,'refundCents',m.refund,'waiting',m.waiting,
   'refundIfCustomerCancels',case when m.state='held' then case when m.label='balance' then m.amount
    else private.customer_refund(m.rule,m.amount,a,now()) end end,
   'refundIfAbsent',case when m.state='held' then case when m.label='balance' then m.amount
    else private.customer_refund(m.rule,m.amount,a,null) end end,
   'feeIfCustomerCancels',case when m.state='card' then case when private.fee_agreed(m.card,a)
    and now()>private.fee_free_until(m.card,a) then m.amount else 0 end end,
   'feeIfAbsent',case when m.state='card' then case when private.fee_agreed(m.card,a) then m.amount else 0 end end,
   'service',coalesce(a.service_name_snapshot,s.name),
   'client',nullif(btrim(concat_ws(' ',coalesce(a.client_first_name_snapshot,m.asked->>'firstName'),
    coalesce(a.client_last_name_snapshot,m.asked->>'lastName'))),''),
   'contact',coalesce(m.asked->>'email',m.asked->>'phone'),
   'startsAt',coalesce(a.starts_at,(m.asked->>'startsAt')::timestamptz,m.created_at)) order by coalesce(a.starts_at,m.created_at) desc,m.id),'[]')
  from(
   select c.id,c.appointment_id,c.service_id,c.created_at,case when c.appointment_id is null then c.booking end as asked,
    c.rule->>'label' as label,c.amount,c.livemode is true as live,c.rule,
    case when c.state<>'confirmed' then coalesce(c.refund_amount,c.amount) end as refund,
    case when c.state='confirmed' then 'held' when c.state='refunded' then 'refunded'
     when c.fee_state='review' then 'review' else 'refunding' end as state,
    c.state='refund_due' and c.fee_state is not distinct from 'charging' and c.fee_intent is not null as waiting,
    null::private.client_checkouts as card
   from private.client_checkouts c where c.business_id=p_business_id
    and c.rule->>'mode'='deposit' and c.state in ('confirmed','refund_due','refunded')
   union all
   select c.id,c.appointment_id,c.service_id,c.created_at,null,'fee',c.amount,c.livemode is true,null,null,'card',false,c
   from private.client_checkouts c where c.business_id=p_business_id and c.rule->>'mode'='card_hold'
    and c.state='confirmed' and c.fee_state is null
   union all
   select b.id,b.appointment_id,null,b.created_at,null,'balance',b.amount,b.livemode,null,
    case when b.state<>'paid' then b.amount end,
    case b.state when 'paid' then 'held' when 'refund_due' then 'refunding' else b.state end,
    b.state='refunding' and b.refund_ref is not null,null
   from private.client_balance_payments b where b.business_id=p_business_id and b.state<>'pending') m
  -- No visit: the slot was gone once she had paid.
  left join public.appointments a on a.id=m.appointment_id and a.business_id=p_business_id
  left join public.services s on s.id=m.service_id and s.business_id=p_business_id
  where case when p_appointment_id is null then m.state in ('refunding','review')
   else a.id=p_appointment_id and (m.state<>'card' or a.status='confirmed') end);
end;$$;

-- A refund Stripe gave up, handed over in cash or by transfer instead.
create or replace function public.client_refund_given(p_business_id uuid,p_id uuid,p_method text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not public.has_business_role(p_business_id,array['owner']::public.business_member_role[]) then
  raise exception 'forbidden' using errcode='42501';end if;
 if p_method is null then raise exception 'invalid_input' using errcode='22023',hint='method';end if;
 update private.client_checkouts set state='refunded',refund_method=p_method,refunded_at=now(),booking=null
  where id=p_id and business_id=p_business_id and state='refund_due' and fee_state='review';
 if found then return true;end if;
 update private.client_balance_payments set state='refunded',refund_method=p_method,refunded_at=now()
  where id=p_id and business_id=p_business_id and state='review';
 return found;
end;$$;

create or replace function public.client_payment_claim()
returns jsonb language plpgsql security definer set search_path='' as $$
declare c private.client_checkouts; b private.client_balance_payments;
begin
 update private.client_checkouts set state='expired' where state='pending' and expires_at<=now();
 -- A payment made in time can be announced late: who to reach stays an hour.
 update private.client_checkouts set booking=null where state='expired' and booking is not null and expires_at<=now()-interval '1 hour';
 -- Stripe may prune idempotency keys after 24 h. Never retry beyond that window.
 update private.client_checkouts set fee_state='review' where fee_state='charging' and fee_intent is null and first_attempt<now()-interval '23 hours';
 update private.client_balance_payments set state='review' where state='refunding' and refund_ref is null and first_attempt<now()-interval '23 hours';
 select ck.* into c from private.client_checkouts ck
 left join public.appointments a on ck.appointment_id=a.id
 where (ck.leased_until is null or ck.leased_until<=now()) and (ck.fee_state is null or ck.fee_state='charging' and ck.fee_intent is null)
 and ((ck.state='refund_due' and (ck.refund_after is null or ck.refund_after<=now()))
  or (ck.state='confirmed' and ck.rule->>'mode'='card_hold'
   and ((ck.rule->>'automatic')::boolean and (ck.fee_after is null or ck.fee_after<=now()) or ck.manual_requested_at is not null)
   and private.connect_fee_due(ck,a)<=now()
   and exists(select from private.connect_accounts where business_id=ck.business_id and account_id=ck.account_id and ready)))
 order by ck.created_at limit 1 for update of ck skip locked;
 if found then
  update private.client_checkouts set first_attempt=coalesce(first_attempt,now()),leased_until=now()+interval '5 minutes',
  fee_state='charging',fee_intent=null where id=c.id;
  return jsonb_build_object('checkoutId',c.id,'account',c.account_id,'customer',c.customer,
  'amount',case when c.state='refund_due' then coalesce(c.refund_amount,c.amount) else c.amount end,
  'method',c.method,'intent',c.intent,'action',case when c.state='refund_due' then 'refund' else 'charge' end);
 end if;
 select * into b from private.client_balance_payments
 where (state='refund_due' or state='refunding' and refund_ref is null) and (leased_until is null or leased_until<=now())
  and (refund_after is null or refund_after<=now())
 order by created_at limit 1 for update skip locked;
 if not found then return null;end if;
 update private.client_balance_payments set state='refunding',refund_ref=null,first_attempt=coalesce(first_attempt,now()),
  leased_until=now()+interval '5 minutes' where id=b.id;
 return jsonb_build_object('checkoutId',b.id,'account',b.account_id,'amount',b.amount,'customer',null,
  'method',null,'intent',b.intent,'action','refund');
end;$$;

-- A visit marked done after a part went back, or while it goes: only what is
-- kept counts.
create or replace function private.money_left(p_appointment_id uuid,p_live boolean)
returns table(total int,deposit int,due int) language sql stable security definer set search_path='' as $$
 select t.total,t.deposit,greatest(0,t.total-t.deposit-t.settled)::int
 from public.appointments a
 cross join lateral(select a.price_cents_snapshot+a.travel_fee_cents_snapshot as total,
  coalesce((select sum(c.amount-case when c.state<>'confirmed' then coalesce(c.refund_amount,c.amount) else 0 end)
   from private.client_checkouts c where c.appointment_id=a.id
   and c.state in ('confirmed','refund_due','refunded') and c.rule->>'mode'='deposit' and (c.livemode is true)=p_live),0)::int as deposit,
  (coalesce((select sum(b.amount) from private.client_balance_payments b where b.appointment_id=a.id
   and b.state='paid' and b.livemode=p_live),0)
  +coalesce((select sum(r.amount) from private.money_received r where r.appointment_id=a.id
   and r.kind<>'returned' and r.corrects is null
   and not exists(select from private.money_received x where x.corrects=r.id)),0))::int as settled) t
 where a.id=p_appointment_id
$$;

create or replace function public.client_payment_settle(p_id uuid,p_ref text,p_success boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 -- p_success null: Stripe took the refund and waits for the balance to cover
 -- it, 45 days at most. It is on its way: only its signed event ends it.
 update private.client_checkouts set fee_state=case when p_success then 'paid' when p_success is null then 'charging' else 'review' end,
 fee_intent=p_ref, state=case when state='refund_due' and p_success then 'refunded' else state end,
 refunded_at=case when state='refund_due' and p_success then now() end,booking=case when p_success then null else booking end
 where id=p_id and fee_state='charging' and fee_intent is null;
 if found then return true;end if;
 update private.client_balance_payments set refund_ref=p_ref,
  state=case when p_success then 'refunded' when p_success is null then 'refunding' else 'review' end,
  refunded_at=case when p_success then now() end where id=p_id and state='refunding' and refund_ref is null;
 -- The signed event may have been faster than Stripe's own answer.
 -- Without a reference (answer lost), it already told more than p_success.
 return found or exists(select from private.client_checkouts where id=p_id and fee_intent=coalesce(p_ref,fee_intent))
  or exists(select from private.client_balance_payments where id=p_id and refund_ref=coalesce(p_ref,refund_ref));
end;$$;

-- What became of a refund, whoever made it: sent by Higani, or by hand from
-- Stripe, for the sum planned or for all of it, even before the visit is
-- cancelled. The last reference is kept: what failed never succeeds after.
create or replace function public.client_refund_event(p_account text,p_object jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare ref text:=p_object->>'id'; pi text:=p_object->>'payment_intent'; cents int:=(p_object->>'amount')::int;
 sent text:=p_object#>>'{metadata,client_payment}';
begin
 if ref is null or pi is null or p_object->>'currency' is distinct from 'eur' then return 'ignored';end if;
 if p_object->>'status'='succeeded' then
  update private.client_checkouts set state='refunded',fee_state='paid',fee_intent=ref,refunded_at=now(),booking=null,
   refund_amount=nullif(cents,amount)
   where account_id=p_account and intent=pi and rule->>'mode'='deposit'
   and state in ('confirmed','refund_due') and cents in (amount,coalesce(refund_amount,amount))
   and (fee_state='charging' or fee_intent is distinct from ref);
  if found then return 'refunded';end if;
  update private.client_balance_payments set state='refunded',refund_ref=ref,refunded_at=now()
   where account_id=p_account and intent=pi and amount=cents and state in ('paid','refund_due','refunding','review')
   and (state='refunding' or refund_ref is distinct from ref);
  if found then return 'refunded';end if;
  -- The fee taken on a kept card: only by hand, from Stripe.
  update private.client_checkouts set state='refunded',refunded_at=now()
   where account_id=p_account and fee_intent=pi and rule->>'mode'='card_hold' and state='confirmed'
   and fee_state='paid' and amount=cents;
  if found then return 'refunded';end if;
 elsif p_object->>'status'='pending' then
  -- Stripe holds it until the balance covers it. Sent by Higani, whose answer
  -- was lost, or by hand: it is on its way, never to be made a second time.
  update private.client_checkouts set state='refund_due',fee_state='charging',fee_intent=ref
   where account_id=p_account and intent=pi and rule->>'mode'='deposit' and (
    sent=id::text and state='refund_due' and fee_state in ('charging','review') and fee_intent is null
    or sent is null and state in ('confirmed','refund_due') and (fee_state is null or fee_state='review')
     and cents in (amount,coalesce(refund_amount,amount)) and fee_intent is distinct from ref);
  if found then return 'waiting';end if;
  update private.client_balance_payments set state='refunding',refund_ref=ref
   where account_id=p_account and intent=pi and (
    sent=id::text and state in ('refunding','review') and refund_ref is null
    or sent is null and state in ('paid','refund_due','review') and amount=cents and refund_ref is distinct from ref);
  if found then return 'waiting';end if;
 elsif p_object->>'status' in ('failed','canceled') then
  -- By hand, for a visit that stands: the money is the professional's again.
  update private.client_checkouts c set state='confirmed',fee_state=null,refund_amount=null,refund_after=null,refunded_at=null
   where account_id=p_account and intent=pi and fee_intent=ref and state in ('refund_due','refunded')
   and first_attempt is null and refund_method is null
   and exists(select from public.appointments where id=c.appointment_id and status in ('confirmed','completed'));
  if found then return 'held';end if;
  update private.client_balance_payments b set state='paid',refund_after=null,refunded_at=null
   where account_id=p_account and intent=pi and refund_ref=ref and state in ('refunding','refunded')
   and first_attempt is null and refund_method is null
   and exists(select from public.appointments where id=b.appointment_id and status in ('confirmed','completed'));
  if found then return 'held';end if;
  update private.client_checkouts set state='confirmed',refunded_at=null
   where account_id=p_account and fee_intent=pi and rule->>'mode'='card_hold' and state='refunded' and amount=cents;
  if found then return 'held';end if;
  -- Otherwise the money is back on the professional's balance: still owed,
  -- unless it was handed over since.
  update private.client_checkouts set state='refund_due',fee_state='review',fee_intent=ref,refunded_at=null
   where account_id=p_account and intent=pi and refund_method is null and (fee_intent=ref and state in ('refund_due','refunded')
    or fee_state='charging' and fee_intent is null and state='refund_due' and sent=id::text);
  if found then return 'review';end if;
  update private.client_balance_payments set state='review',refund_ref=ref,refunded_at=null
   where account_id=p_account and intent=pi and refund_method is null and (refund_ref=ref and state in ('refunding','refunded','review')
    or state='refunding' and refund_ref is null and sent=id::text);
  if found then return 'review';end if;
 end if;
 return 'ignored';
end;$$;

-- The invoice of a visit deducts what was paid in advance and kept, not a
-- deposit given back since. Not yet sent, for an absence taken back: kept.
create or replace function private.deposit_kept(p_appointment_id uuid)
returns int language sql stable security definer set search_path='' as $$
 select c.amount-case when c.state='refunded' or c.state='refund_due' and c.fee_state is not null
  then coalesce(c.refund_amount,c.amount) else 0 end
 from private.client_checkouts c where c.appointment_id=p_appointment_id and c.rule->>'mode'='deposit'
$$;
revoke all on function private.deposit_kept(uuid) from public;
do $$
declare def text:=pg_get_functiondef('private.capture_client_document()'::regprocedure); was text:='amount:=coalesce(amount,0);';
begin
 if position('deposit_kept' in def)>0 then return;end if;
 if position(was in def)=0 then raise exception 'capture_client_document changed';end if;
 execute replace(def,was,'amount:=least(coalesce(amount,0),private.deposit_kept(a.id));');
end$$;

-- Received the day it came, returned the day it left: a past month never
-- changes. Money refused at once (a slot already gone) was never hers.
create or replace function private.money_in(p_business_id uuid,p_timezone text)
returns table(id uuid,source text,kind text,amount int,currency text,method text,label text,
 appointment_id uuid,day date,at timestamptz,live boolean,corrected boolean)
language sql stable security definer set search_path='' as $$
 select r.id,'manual',r.kind,r.amount,r.currency,r.method,r.label,r.appointment_id,r.day,r.recorded_at,true,
  exists(select from private.money_received c where c.corrects=r.id)
 from private.money_received r where r.business_id=p_business_id and r.corrects is null
 union all
 select o.id,'online',k.kind,k.amount,'EUR',k.method,o.label,o.appointment_id,
  (k.at at time zone p_timezone)::date,k.at,o.live,false
 from(
  select c.id,c.amount,c.rule->>'label' as label,c.appointment_id,c.livemode is true as live,c.paid_at,c.refunded_at,
   coalesce(c.refund_amount,c.amount) as back,c.refund_method
  from private.client_checkouts c where c.business_id=p_business_id and c.rule->>'mode'='deposit'
   and c.appointment_id is not null and c.paid_at is not null and c.state in ('confirmed','refund_due','refunded')
  union all
  select c.id,c.amount,'fee',c.appointment_id,c.livemode is true,c.first_attempt,c.refunded_at,c.amount,null
  from private.client_checkouts c where c.business_id=p_business_id and c.rule->>'mode'='card_hold'
   and c.state in ('confirmed','refunded') and c.fee_state='paid'
  union all
  select b.id,b.amount,'balance',b.appointment_id,b.livemode,b.paid_at,b.refunded_at,b.amount,b.refund_method
  from private.client_balance_payments b where b.business_id=p_business_id and b.state<>'pending'
 ) o cross join lateral(values('received',o.paid_at,o.amount,'online'),
  ('returned',o.refunded_at,o.back,coalesce(o.refund_method,'online'))) k(kind,at,amount,method) where k.at is not null
$$;

create or replace function public.client_hub_balance(p_session_token text,p_business_id uuid,p_appointment_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform public.client_hub_appointment(p_session_token,p_business_id,p_appointment_id);
 return jsonb_build_object('totalCents',(select total from private.money_left(p_appointment_id,true)),
  'dueCents',(select amount from private.balance_payable(p_appointment_id)),
  'paidCents',(select coalesce(sum(amount),0) from private.client_balance_payments
   where appointment_id=p_appointment_id and state='paid'),
  'refunding',exists(select from private.client_balance_payments
   where appointment_id=p_appointment_id and state in ('refund_due','refunding','review'))
   or exists(select from private.client_checkouts where appointment_id=p_appointment_id and state='refund_due'),
  'refundedCents',(select coalesce(sum(amount),0) from private.client_balance_payments
    where appointment_id=p_appointment_id and state='refunded')
   +(select coalesce(sum(coalesce(refund_amount,amount)),0) from private.client_checkouts
    where appointment_id=p_appointment_id and state='refunded'),
  -- The part of it that did not go back on the card.
  'refundedByHandCents',(select coalesce(sum(amount),0) from private.client_balance_payments
    where appointment_id=p_appointment_id and state='refunded' and refund_method is not null)
   +(select coalesce(sum(coalesce(refund_amount,amount)),0) from private.client_checkouts
    where appointment_id=p_appointment_id and state='refunded' and refund_method is not null),
  -- Shown before she confirms that she cancels. Null: nothing paid online.
  'ifCancelled',(select jsonb_build_object('refundCents',private.customer_refund(c.rule,c.amount,a,now()),
    'keptCents',c.amount-private.customer_refund(c.rule,c.amount,a,now()))
   from private.client_checkouts c join public.appointments a on a.id=c.appointment_id
   where a.id=p_appointment_id and a.status='confirmed' and a.starts_at>now()
    and c.state='confirmed' and c.rule->>'mode'='deposit'),
  -- A card kept: the fee she then owes, 0 in time. Null: no card kept.
  'feeIfCancelled',(select case when now()>private.fee_free_until(c,a) then c.amount else 0 end
   from private.client_checkouts c join public.appointments a on a.id=c.appointment_id
   where a.id=p_appointment_id and a.status='confirmed' and a.starts_at>now()
    and c.fee_state is null and private.fee_agreed(c,a)));
end;$$;

revoke all on function public.agenda_cancel_for_client(uuid,uuid,int,text),
 public.client_refund_given(uuid,uuid,text),
 public.client_online_money(uuid,uuid) from public,anon,authenticated;
grant execute on function public.agenda_cancel_for_client(uuid,uuid,int,text),
 public.client_refund_given(uuid,uuid,text),
 public.client_online_money(uuid,uuid) to authenticated;
revoke all on function public.client_refund_event(text,jsonb) from public,anon,authenticated;
grant execute on function public.client_refund_event(text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
