begin;
-- Three more ways to be paid online: the whole price when booking, the rest
-- of a deposit once the visit has begun, and one rule for every service.

alter table private.client_payment_rules drop constraint if exists client_payment_rules_label_check;
alter table private.client_payment_rules add constraint client_payment_rules_label_check
 check(label in ('acompte','arrhes','fee','total'));
alter table private.client_payment_rules add column if not exists balance_online boolean not null default false;
alter table private.client_payment_rules drop constraint if exists client_payment_rules_total;
alter table private.client_payment_rules add constraint client_payment_rules_total
 check(label<>'total' or (unit='percent' and value=100));
alter table private.client_payment_rules drop constraint if exists client_payment_rules_balance;
alter table private.client_payment_rules add constraint client_payment_rules_balance
 check(not balance_online or label in ('acompte','arrhes'));

-- The key appears only when chosen: rules already agreed to stay identical,
-- so a payment in progress while this runs is still accepted.
create or replace function private.connect_rule_json(r private.client_payment_rules)
returns jsonb language sql immutable set search_path='' as $$
 select case when r.mode is null then '{"mode":"none"}'::jsonb else
 jsonb_build_object('mode',r.mode,'label',r.label,'unit',r.unit,'value',r.value,
 'delayDays',r.delay_days,'automatic',r.automatic,'revision',r.revision)
 ||case when r.balance_online then '{"balanceOnline":true}'::jsonb else '{}'::jsonb end end
$$;

create or replace function public.client_payment_rule(p_business_id uuid,p_service_id uuid,p_rule jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r private.client_payment_rules;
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
   if p_rule->>'unit'='cents' and (p_rule->>'value')::int<50 then
    raise exception 'invalid_input' using errcode='22023';end if;
   insert into private.client_payment_rules as was(business_id,service_id,mode,label,unit,value,delay_days,automatic,balance_online)
   values(p_business_id,p_service_id,p_rule->>'mode',p_rule->>'label',p_rule->>'unit',(p_rule->>'value')::int,
    coalesce((p_rule->>'delayDays')::int,0),coalesce((p_rule->>'automatic')::boolean,false),
    coalesce((p_rule->>'balanceOnline')::boolean,false))
   on conflict(service_id) do update set
    -- The same terms saved again keep their revision: whoever is paying
    -- right now agreed to exactly these.
    revision=case when (was.mode,was.label,was.unit,was.value,was.delay_days,was.automatic,was.balance_online)
     =(excluded.mode,excluded.label,excluded.unit,excluded.value,excluded.delay_days,excluded.automatic,excluded.balance_online)
     then was.revision else gen_random_uuid() end,
    mode=excluded.mode,label=excluded.label,unit=excluded.unit,value=excluded.value,
    delay_days=excluded.delay_days,automatic=excluded.automatic,balance_online=excluded.balance_online
   where was.business_id=excluded.business_id;
   if not found then raise exception 'forbidden' using errcode='42501';end if;
  end if;
 end if;
 select * into r from private.client_payment_rules where business_id=p_business_id and service_id=p_service_id;
 return private.connect_rule_json(r);
end;$$;

-- One rule for every active service, all or nothing. A service whose price
-- cannot carry it (free, or cheaper than a fixed amount) keeps its own, and
-- is named in the answer.
create or replace function public.client_payment_rule_all(p_business_id uuid,p_rule jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s record; cents numeric; applied int:=0; skipped jsonb:='[]';
begin
 if not public.has_business_role(p_business_id,array['owner']::public.business_member_role[]) then
  raise exception 'forbidden' using errcode='42501';end if;
 if p_rule->>'mode' is null then raise exception 'invalid_input' using errcode='22023';end if;
 perform private.lock_business_schedule(p_business_id);
 for s in select id,price_cents from public.services where business_id=p_business_id and active order by id loop
  cents:=case when p_rule->>'unit'='percent' then round(s.price_cents::numeric*(p_rule->>'value')::int/100)
   else (p_rule->>'value')::int end;
  if p_rule->>'mode'='none' or cents between 50 and s.price_cents then
   perform public.client_payment_rule(p_business_id,s.id,p_rule);
   applied:=applied+1;
  else skipped:=skipped||to_jsonb(s.id);end if;
 end loop;
 return jsonb_build_object('applied',applied,'skipped',skipped);
end;$$;
revoke all on function public.client_payment_rule_all(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.client_payment_rule_all(uuid,jsonb) to authenticated;

-- The rest of a visit, paid by its customer from her own space.
create table if not exists private.client_balance_payments(
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses on delete cascade,
 appointment_id uuid not null,
 account_id text not null, amount int not null check(amount between 50 and 99999999),
 livemode boolean not null, created_at timestamptz not null default now(),
 state text not null default 'pending' check(state in ('pending','paid','refund_due','refunding','refunded','review')),
 intent text, event_id text, paid_at timestamptz,
 first_attempt timestamptz, leased_until timestamptz, refund_ref text,
 unique(account_id,intent), unique(account_id,event_id),
 foreign key(appointment_id,business_id) references public.appointments(id,business_id)
);
create index if not exists client_balance_visit on private.client_balance_payments(appointment_id,business_id);
create index if not exists client_balance_business on private.client_balance_payments(business_id);
create index if not exists client_balance_refund on private.client_balance_payments(created_at) where state in ('refund_due','refunding');
revoke all on private.client_balance_payments from public,anon,authenticated;

-- What a visit costs, what was paid when booking, and what is left. A test
-- payment only ever counts among tests.
create or replace function private.money_left(p_appointment_id uuid,p_live boolean)
returns table(total int,deposit int,due int) language sql stable security definer set search_path='' as $$
 select t.total,t.deposit,greatest(0,t.total-t.deposit-t.settled)::int
 from public.appointments a
 cross join lateral(select a.price_cents_snapshot+a.travel_fee_cents_snapshot as total,
  coalesce((select sum(c.amount) from private.client_checkouts c where c.appointment_id=a.id
   and c.state='confirmed' and c.rule->>'mode'='deposit' and (c.livemode is true)=p_live),0)::int as deposit,
  (coalesce((select sum(b.amount) from private.client_balance_payments b where b.appointment_id=a.id
   and b.state='paid' and b.livemode=p_live),0)
  +coalesce((select sum(r.amount) from private.money_received r where r.appointment_id=a.id
   and r.kind<>'returned' and r.corrects is null
   and not exists(select from private.money_received x where x.corrects=r.id)),0))::int as settled) t
 where a.id=p_appointment_id
$$;
revoke all on function private.money_left(uuid,boolean) from public;

create or replace function private.money_due(p_business_id uuid,p_appointment_id uuid default null)
returns table(appointment_id uuid,total int,deposit int,due int)
language sql stable security definer set search_path='' as $$
 select a.id,t.total,t.deposit,t.due
 from public.appointments a cross join lateral private.money_left(a.id,true) t
 where a.business_id=p_business_id and (p_appointment_id is null or a.id=p_appointment_id)
  and (a.status='completed' or (a.status='confirmed' and a.ends_at<=now()))
  and not exists(select from private.session_debits d where d.appointment_id=a.id and d.credited_at is null)
$$;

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
 union all
 select b.id,'online','received',b.amount,'EUR','online','balance',b.appointment_id,
  (b.paid_at at time zone p_timezone)::date,b.paid_at,b.livemode,false
 from private.client_balance_payments b where b.business_id=p_business_id and b.state='paid'
$$;

-- What this customer can pay now, or null. The professional chose it in the
-- terms agreed when booking. shortcut: only from the start of the visit, so
-- a cancelled visit never holds its full price; open it earlier once refunds
-- on cancellation are automatic.
create or replace function private.balance_payable(p_appointment_id uuid)
returns table(amount int,account text,live boolean) language sql stable security definer set search_path='' as $$
 select t.due,k.account_id,c.livemode
 from public.appointments a
 join private.client_checkouts c on c.appointment_id=a.id and c.business_id=a.business_id
 join private.connect_accounts k on k.business_id=a.business_id and k.ready
 cross join lateral private.money_left(a.id,c.livemode) t
 where a.id=p_appointment_id and c.state='confirmed' and c.rule->'balanceOnline'='true'::jsonb
  and c.livemode is not null and a.currency='EUR' and a.starts_at<=now()
  and a.status in ('confirmed','completed') and t.due>=50
  and not exists(select from private.session_debits d where d.appointment_id=a.id and d.credited_at is null)
$$;
revoke all on function private.balance_payable(uuid) from public;

create or replace function public.client_hub_balance(p_session_token text,p_business_id uuid,p_appointment_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform public.client_hub_appointment(p_session_token,p_business_id,p_appointment_id);
 return jsonb_build_object('totalCents',(select total from private.money_left(p_appointment_id,true)),
  'dueCents',(select amount from private.balance_payable(p_appointment_id)),
  'paidCents',(select coalesce(sum(amount),0) from private.client_balance_payments
   where appointment_id=p_appointment_id and state='paid'),
  -- Paid twice at once, or already settled on the spot: it goes back.
  'refunding',exists(select from private.client_balance_payments
   where appointment_id=p_appointment_id and state in ('refund_due','refunding','review')));
end;$$;

create or replace function public.client_hub_balance_start(p_session_token text,p_business_id uuid,p_appointment_id uuid,p_accepted_cents int)
returns jsonb language plpgsql security definer set search_path='' as $$
declare owed record; b private.client_balance_payments;
begin
 perform private.hub_lock_for_write(p_session_token,p_business_id,p_appointment_id,now());
 select * into owed from private.balance_payable(p_appointment_id);
 if owed.amount is null or owed.amount is distinct from p_accepted_cents then raise exception 'stale_payment';end if;
 -- The same attempt while Stripe still remembers its key: one intent.
 select * into b from private.client_balance_payments where appointment_id=p_appointment_id and state='pending'
  and amount=owed.amount and account_id=owed.account and livemode=owed.live and created_at>now()-interval '23 hours'
  order by created_at desc limit 1;
 if not found then
  if (select count(*) from private.client_balance_payments where appointment_id=p_appointment_id
   and created_at>now()-interval '24 hours')>=10 then raise exception 'rate_limited';end if;
  insert into private.client_balance_payments(business_id,appointment_id,account_id,amount,livemode)
  values(p_business_id,p_appointment_id,owed.account,owed.amount,owed.live) returning * into b;
 end if;
 return jsonb_build_object('paymentId',b.id,'account',b.account_id,'amount',b.amount);
end;$$;

create or replace function public.client_balance_bind(p_id uuid,p_account text,p_intent text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 update private.client_balance_payments set intent=p_intent where id=p_id and account_id=p_account
  and state='pending' and p_intent ~ '^pi_[A-Za-z0-9]+$' and (intent is null or intent=p_intent);
 return found;
end;$$;

-- Only a signed, matching success counts. Settled meanwhile, cancelled or
-- changed: the money is sent back, never kept.
create or replace function public.client_balance_confirm(p_id uuid,p_account text,p_event text,p_object jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare b private.client_balance_payments;
begin
 select * into b from private.client_balance_payments where id=p_id and account_id=p_account;
 if not found then return 'ignored';end if;
 perform private.lock_business_schedule(b.business_id);
 perform from public.appointments where id=b.appointment_id for update;
 select * into b from private.client_balance_payments where id=p_id for update;
 if p_event is null or b.intent is null or b.intent is distinct from p_object->>'id'
  or p_object->>'object' is distinct from 'payment_intent' or p_object->>'status' is distinct from 'succeeded'
  or p_object#>>'{metadata,balance}' is distinct from b.id::text
  or (p_object->>'amount')::int is distinct from b.amount
  or (p_object->>'amount_received')::int is distinct from b.amount
  or p_object->>'currency' is distinct from 'eur'
  or coalesce((p_object->>'application_fee_amount')::int,0)<>0
  or p_object->'livemode' is distinct from to_jsonb(b.livemode)
 then return 'ignored';end if;
 if b.event_id is not null then return b.state;end if;
 update private.client_balance_payments set event_id=p_event,paid_at=now(),
  state=case when b.amount=(select amount from private.balance_payable(b.appointment_id)) then 'paid' else 'refund_due' end
 where id=b.id returning state into b.state;
 return b.state;
end;$$;

create or replace function public.client_payment_claim()
returns jsonb language plpgsql security definer set search_path='' as $$
declare c private.client_checkouts; b private.client_balance_payments;
begin
 update private.client_checkouts set state='expired',booking=null where state='pending' and expires_at<=now();
 -- Stripe may prune idempotency keys after 24 h. Never retry beyond that window.
 update private.client_checkouts set fee_state='review' where fee_state='charging' and first_attempt<now()-interval '23 hours';
 update private.client_balance_payments set state='review' where state='refunding' and first_attempt<now()-interval '23 hours';
 select ck.* into c from private.client_checkouts ck
 left join public.appointments a on ck.appointment_id=a.id
 where (ck.leased_until is null or ck.leased_until<=now()) and (ck.fee_state is null or ck.fee_state='charging')
 and (ck.state='refund_due' or (ck.state='confirmed' and ck.rule->>'mode'='card_hold'
   and ((ck.rule->>'automatic')::boolean or ck.manual_requested_at is not null)
   and private.connect_fee_due(ck,a)<=now()
   and exists(select from private.connect_accounts where business_id=ck.business_id and account_id=ck.account_id and ready)))
 order by ck.created_at limit 1 for update of ck skip locked;
 if found then
  update private.client_checkouts set first_attempt=coalesce(first_attempt,now()),leased_until=now()+interval '5 minutes',
  fee_state='charging' where id=c.id;
  return jsonb_build_object('checkoutId',c.id,'account',c.account_id,'amount',c.amount,'customer',c.customer,
  'method',c.method,'intent',c.intent,'action',case when c.state='refund_due' then 'refund' else 'charge' end);
 end if;
 select * into b from private.client_balance_payments
 where state in ('refund_due','refunding') and (leased_until is null or leased_until<=now())
 order by created_at limit 1 for update skip locked;
 if not found then return null;end if;
 update private.client_balance_payments set state='refunding',first_attempt=coalesce(first_attempt,now()),
  leased_until=now()+interval '5 minutes' where id=b.id;
 return jsonb_build_object('checkoutId',b.id,'account',b.account_id,'amount',b.amount,'customer',null,
  'method',null,'intent',b.intent,'action','refund');
end;$$;

create or replace function public.client_payment_settle(p_id uuid,p_ref text,p_success boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 update private.client_checkouts set fee_state=case when p_success then 'paid' else 'review' end,
 fee_intent=p_ref, state=case when state='refund_due' and p_success then 'refunded' else state end
 where id=p_id and fee_state='charging';
 if found then return true;end if;
 update private.client_balance_payments set refund_ref=p_ref,
  state=case when p_success then 'refunded' else 'review' end where id=p_id and state='refunding';
 return found;
end;$$;

revoke all on function public.client_hub_balance(text,uuid,uuid),public.client_hub_balance_start(text,uuid,uuid,int),
 public.client_balance_bind(uuid,text,text),public.client_balance_confirm(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.client_hub_balance(text,uuid,uuid),public.client_hub_balance_start(text,uuid,uuid,int),
 public.client_balance_bind(uuid,text,text),public.client_balance_confirm(uuid,text,text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
