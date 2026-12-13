begin;
-- Only a trusted, verified Connect onboarding can populate this mapping.
create table if not exists private.connect_accounts(
 business_id uuid primary key references public.businesses on delete cascade,
 account_id text unique not null check(account_id ~ '^acct_[A-Za-z0-9]+$'),
 ready boolean not null default false
);
create table if not exists private.client_payment_rules(
 business_id uuid not null, service_id uuid primary key,
 foreign key(service_id,business_id) references public.services(id,business_id) on delete cascade,
 revision uuid not null default gen_random_uuid(),
 mode text not null check(mode in ('deposit','card_hold')),
 label text not null check(label in ('acompte','arrhes','fee')),
 unit text not null check(unit in ('cents','percent')),
 value integer not null check(value between 1 and 99999999),
 delay_days integer not null default 0 check(delay_days between 0 and 30),
 automatic boolean not null default false,
 check((mode='card_hold')=(label='fee')),
 check(unit <> 'percent' or value<=100),
 check(mode='card_hold' or (not automatic and delay_days=0))
);
create table if not exists private.client_checkouts(
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses on delete cascade,
 service_id uuid not null, request_id uuid not null,
 unique(business_id,request_id),
 fingerprint text not null, network_key text not null, booking jsonb,
 account_id text not null, rule jsonb not null, total integer not null,
 amount integer not null check(amount between 50 and 99999999 and amount<=total),
 occupied tstzrange not null, created_at timestamptz not null default now(), expires_at timestamptz not null,
 state text not null check(state in ('pending','committing','confirmed','expired','refund_due','refunded')),
 intent text, customer text, method text, unique(account_id,intent),
 bound_client uuid, appointment_id uuid unique, foreign key(appointment_id,business_id) references public.appointments(id,business_id),
 foreign key(service_id,business_id) references public.services(id,business_id),
 paid_at timestamptz, event_id text, unique(account_id,event_id),
 manual_requested_at timestamptz, fee_state text check(fee_state in ('charging','paid','review')),
 first_attempt timestamptz, leased_until timestamptz, fee_intent text
);
-- Only the signed event tells us the mode. Leave old events unknown.
alter table private.client_checkouts add column if not exists livemode boolean;
create index if not exists client_checkout_open on private.client_checkouts(business_id,expires_at) where state='pending';
create index if not exists client_checkout_network on private.client_checkouts(network_key,created_at);
revoke all on private.connect_accounts, private.client_payment_rules, private.client_checkouts from public,anon,authenticated;

create or replace function private.connect_rule_json(r private.client_payment_rules)
returns jsonb language sql immutable set search_path='' as $$
 select case when r.mode is null then '{"mode":"none"}'::jsonb else
 jsonb_build_object('mode',r.mode,'label',r.label,'unit',r.unit,'value',r.value,
 'delayDays',r.delay_days,'automatic',r.automatic,'revision',r.revision) end
$$;
revoke all on function private.connect_rule_json(private.client_payment_rules) from public;

create or replace function public.client_payment_policy(p_slug text,p_service_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select private.connect_rule_json(r) from public.services s
 left join private.client_payment_rules r on r.service_id=s.id and r.business_id=s.business_id
 where s.id=p_service_id and s.business_id=private.business_id_by_slug(p_slug)
 and private.service_publicly_bookable(s.business_id,s.id)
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
   insert into private.client_payment_rules(business_id,service_id,mode,label,unit,value,delay_days,automatic)
   values(p_business_id,p_service_id,p_rule->>'mode',p_rule->>'label',p_rule->>'unit',(p_rule->>'value')::int,
    coalesce((p_rule->>'delayDays')::int,0),coalesce((p_rule->>'automatic')::boolean,false))
   on conflict(service_id) do update set revision=gen_random_uuid(), mode=excluded.mode,label=excluded.label,
    unit=excluded.unit,value=excluded.value,delay_days=excluded.delay_days,automatic=excluded.automatic
   where client_payment_rules.business_id=excluded.business_id;
   if not found then raise exception 'forbidden' using errcode='42501';end if;
  end if;
 end if;
 select * into r from private.client_payment_rules where business_id=p_business_id and service_id=p_service_id;
 return private.connect_rule_json(r);
end;$$;

-- Add live holds to the existing busy multirange, including the business buffer.
-- Expiry is a read-time condition, independent of cleanup and cron liveness.
do $$ begin
 if to_regprocedure('private.external_busy_before_connect(uuid,timestamptz,timestamptz)') is null then
  alter function private.external_busy(uuid,timestamptz,timestamptz) rename to external_busy_before_connect;
 end if;
end $$;
create or replace function private.external_busy(p_business_id uuid,p_from timestamptz,p_to timestamptz)
returns tstzmultirange language sql stable set search_path='' as $$
 select private.external_busy_before_connect(p_business_id,p_from,p_to) +
 coalesce(range_agg(c.occupied),'{}'::tstzmultirange) from private.client_checkouts c
 where c.business_id=p_business_id and c.state='pending' and c.expires_at>now() and c.occupied && tstzrange(p_from,p_to,'[)')
$$;
revoke all on function private.external_busy(uuid,timestamptz,timestamptz) from public;

-- Last line of defense for the legacy booking RPC. Only the authenticated
-- webhook transaction can ever expose a committing row. The checkout uses
-- this exception to obtain the validated price without committing a client,
-- promotion, appointment, e-mail or notification.
create or replace function private.connect_guard()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='cancelled' then return new; end if;
 if tg_op='UPDATE' and old.status<>'cancelled' and old.occupied_window=new.occupied_window then return new;end if;
 if exists(select from private.client_checkouts c where c.business_id=new.business_id
    and c.state='pending' and c.expires_at>clock_timestamp() and c.occupied && new.occupied_window)
 then raise exception 'slot_unavailable';end if;
 if tg_op='INSERT' and new.created_by is null and exists(select from private.client_payment_rules r
   where r.business_id=new.business_id and r.service_id=new.service_id) and not exists(
   select from private.client_checkouts c where c.business_id=new.business_id and c.service_id=new.service_id
    and c.request_id=new.creation_request_id and c.state='committing' and c.intent is not null
    and c.total=new.price_cents_snapshot and c.occupied=new.occupied_window)
 then raise exception 'payment_required' using errcode='HP402',detail=jsonb_build_object(
   'price',new.price_cents_snapshot,'ends',new.ends_at,'currency',new.currency,'occupied',new.occupied_window)::text;
 end if;
 return new;
end;$$;
revoke all on function private.connect_guard() from public;
create or replace trigger zz_connect_guard before insert or update on public.appointments
 for each row execute function private.connect_guard();

create or replace function private.connect_book(b jsonb,ip inet)
returns uuid language sql set search_path='' as $$
 select appointment_id from private.create_public_booking_at(now(),b->>'slug',(b->>'serviceId')::uuid,
 (b->>'startsAt')::timestamptz,b->>'firstName',b->>'email',b->>'lastName',b->>'phone',(b->>'requestId')::uuid,ip,
 array(select jsonb_array_elements_text(b->'optionChoiceIds')::uuid),
 (b->>'expectedPriceCents')::integer,(b->>'expectedDurationMinutes')::integer,b->>'quoteRef')
$$;
revoke all on function private.connect_book(jsonb,inet) from public;

create or replace function public.client_checkout_start(p_booking jsonb,p_ip inet,p_revision uuid,p_accepted_cents int)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 biz uuid:=private.business_id_by_slug(p_booking->>'slug');
 svc uuid:=(p_booking->>'serviceId')::uuid; req uuid:=(p_booking->>'requestId')::uuid;
 r private.client_payment_rules; c private.client_checkouts; acct text; detail text; info jsonb;
 fingerprint_hash text:=private.abuse_key('checkout:'||p_booking::text);
 net text:=private.abuse_key('network:'||case when family(p_ip)=4 then host(p_ip) else network(set_masklen(p_ip,64))::text end);
 total int; amount int; deadline timestamptz;
begin
 if biz is null or req is null or p_ip is null then raise exception 'invalid_input' using errcode='22023';end if;
 perform private.lock_business_schedule(biz);
 select * into c from private.client_checkouts where business_id=biz and request_id=req;
 if found then
  if c.fingerprint<>fingerprint_hash or (c.rule->>'revision')::uuid is distinct from p_revision or c.amount is distinct from p_accepted_cents
   then raise exception 'idempotency_conflict';end if;
  if c.state<>'pending' or c.expires_at<=clock_timestamp() then raise exception 'checkout_closed';end if;
 else
  select * into r from private.client_payment_rules where business_id=biz and service_id=svc;
  if r.revision is null or r.revision is distinct from p_revision then raise exception 'quote_changed';end if;
  select account_id into acct from private.connect_accounts where business_id=biz and ready;
  if acct is null then raise exception 'connect_unavailable';end if;
  perform pg_advisory_xact_lock(hashtextextended('public_booking_network:'||net,0));
  if (select count(*) from private.client_checkouts where network_key=net and created_at>now()-interval '1 hour')>=5
   or (select count(*) from private.client_checkouts where network_key=net and created_at>now()-interval '24 hours' and business_id=biz)>=3
   or (select count(*) from private.client_checkouts where network_key=net and created_at>now()-interval '24 hours')>=15
   then raise exception 'rate_limited';end if;
  begin
   perform private.connect_book(p_booking,p_ip);
   raise exception 'idempotency_conflict';
  exception when sqlstate 'HP402' then
   get stacked diagnostics detail=pg_exception_detail;
   info:=detail::jsonb;
  end;
  total:=(info->>'price')::int;
  amount:=case when r.unit='cents' then r.value else round(total::numeric*r.value/100)::int end;
  if info->>'currency'<>'EUR' or amount not between 50 and least(total,99999999)
     or amount is distinct from p_accepted_cents then raise exception 'quote_changed';end if;
  deadline:=least(now()+interval '10 minutes',(p_booking->>'startsAt')::timestamptz,
    (select valid_until from private.offer_quotes where ref=p_booking->>'quoteRef' and business_id=biz));
  if deadline<=clock_timestamp() then raise exception 'slot_unavailable';end if;
  insert into private.client_checkouts(business_id,service_id,request_id,booking,fingerprint,network_key,account_id,rule,total,amount,occupied,expires_at,state)
  values(biz,svc,req,p_booking,fingerprint_hash,net,acct,private.connect_rule_json(r),total,amount,(info->>'occupied')::tstzrange,deadline,'pending')
  returning * into c;
 end if;
 return jsonb_build_object('checkoutId',c.id,'account',c.account_id,'amount',c.amount,'mode',c.rule->>'mode','expiresAt',c.expires_at);
end;$$;

create or replace function public.client_checkout_bind(p_id uuid,p_account text,p_intent text,p_customer text default null)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 update private.client_checkouts set intent=p_intent,customer=p_customer
 where id=p_id and account_id=p_account and state='pending' and expires_at>clock_timestamp()
 and (intent is null or (intent=p_intent and customer is not distinct from p_customer))
 and ((rule->>'mode'='deposit' and p_intent ~ '^pi_[A-Za-z0-9]+$' and p_customer is null)
 or (rule->>'mode'='card_hold' and p_intent ~ '^seti_[A-Za-z0-9]+$' and p_customer ~ '^cus_[A-Za-z0-9]+$'));
 return found;
end;$$;

-- A signed, matching success is the only path to committing. Never book
-- against another account, or silently accept a changed service or offer.
create or replace function public.client_checkout_confirm(p_id uuid,p_account text,p_event text,p_object jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare c private.client_checkouts; biz uuid; appt uuid; deposit boolean; actual jsonb;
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
 select private.connect_rule_json(r) into actual from private.client_payment_rules r where r.service_id=c.service_id;
 if c.state='pending' and c.expires_at>clock_timestamp() and actual=c.rule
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
  when deposit then 'refund_due' else 'expired' end, appointment_id=appt,bound_client=(select client_id from public.appointments where id=appt),booking=null,event_id=p_event,
  livemode=case when jsonb_typeof(p_object->'livemode')='boolean' then (p_object->>'livemode')::boolean end,
  paid_at=case when deposit then now() end,
  method=case when not deposit and appt is not null then p_object->>'payment_method' end
 where id=c.id returning state into c.state;
 return c.state;
end;$$;

-- Fees are eligible after the recorded no-show or a cancellation by the
-- customer inside the agreed notice window. No inference from free text.
create or replace function private.connect_fee_due(c private.client_checkouts, a public.appointments)
returns timestamptz language sql stable set search_path='' as $$
 select case when c.state='confirmed' and c.rule->>'mode'='card_hold' and c.method is not null
  and a.id=c.appointment_id and a.business_id=c.business_id and a.service_id=c.service_id
  and a.price_cents_snapshot=c.total
  and a.client_id=c.bound_client
 then case when a.status='no_show' then a.starts_at+make_interval(hours=>24*(c.rule->>'delayDays')::int)
 when a.status='cancelled' then (
  select h.occurred_at from private.hub_appointment_changes h
  where h.appointment_id=a.id and h.business_id=a.business_id and h.kind='cancel'
   and h.version_after=a.version and h.occurred_at>a.starts_at-make_interval(hours=>24*(c.rule->>'delayDays')::int)
 ) end end
$$;
revoke all on function private.connect_fee_due(private.client_checkouts, public.appointments) from public;

create or replace function public.client_request_fee(p_business_id uuid,p_appointment_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not public.has_business_role(p_business_id,array['owner']::public.business_member_role[]) then
  raise exception 'forbidden' using errcode='42501';end if;
 update private.client_checkouts c set manual_requested_at=now() from public.appointments a
 where c.business_id=p_business_id and c.appointment_id=p_appointment_id and a.id=c.appointment_id
 and c.fee_state is null and c.manual_requested_at is null and private.connect_fee_due(c,a)<=now();
 return found;
end;$$;

create or replace function public.client_payment_claim()
returns jsonb language plpgsql security definer set search_path='' as $$
declare c private.client_checkouts;
begin
 update private.client_checkouts set state='expired',booking=null where state='pending' and expires_at<=now();
 -- Stripe may prune idempotency keys after 24 h. Never retry beyond that window.
 update private.client_checkouts set fee_state='review' where fee_state='charging' and first_attempt<now()-interval '23 hours';
 select ck.* into c from private.client_checkouts ck
 left join public.appointments a on ck.appointment_id=a.id
 where (ck.leased_until is null or ck.leased_until<=now()) and (ck.fee_state is null or ck.fee_state='charging')
 and (ck.state='refund_due' or (ck.state='confirmed' and ck.rule->>'mode'='card_hold'
   and ((ck.rule->>'automatic')::boolean or ck.manual_requested_at is not null)
   and private.connect_fee_due(ck,a)<=now()
   and exists(select from private.connect_accounts where business_id=ck.business_id and account_id=ck.account_id and ready)))
 order by ck.created_at limit 1 for update of ck skip locked;
 if not found then return null;end if;
 update private.client_checkouts set first_attempt=coalesce(first_attempt,now()),leased_until=now()+interval '5 minutes',
 fee_state='charging' where id=c.id;
 return jsonb_build_object('checkoutId',c.id,'account',c.account_id,'amount',c.amount,'customer',c.customer,
 'method',c.method,'intent',c.intent,'action',case when c.state='refund_due' then 'refund' else 'charge' end);
end;$$;

create or replace function public.client_payment_settle(p_id uuid,p_ref text,p_success boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 update private.client_checkouts set fee_state=case when p_success then 'paid' else 'review' end,
 fee_intent=p_ref, state=case when state='refund_due' and p_success then 'refunded' else state end
 where id=p_id and fee_state='charging';
 return found;
end;$$;

revoke all on function public.client_payment_policy(text,uuid),public.client_payment_rule(uuid,uuid,jsonb),
 public.client_request_fee(uuid,uuid),public.client_checkout_start(jsonb,inet,uuid,int),
 public.client_checkout_bind(uuid,text,text,text),public.client_checkout_confirm(uuid,text,text,jsonb),
 public.client_payment_claim(),public.client_payment_settle(uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.client_payment_policy(text,uuid) to service_role;
grant execute on function public.client_payment_rule(uuid,uuid,jsonb),public.client_request_fee(uuid,uuid) to authenticated;
grant execute on function public.client_checkout_start(jsonb,inet,uuid,int),
 public.client_checkout_bind(uuid,text,text,text),public.client_checkout_confirm(uuid,text,text,jsonb),
 public.client_payment_claim(),public.client_payment_settle(uuid,text,boolean) to service_role;

-- Only the server can bind an account. New ids cannot replace an existing link.
create or replace function public.client_connect_account(p_business_id uuid,p_account text default null,p_ready boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_account is not null then
  insert into private.connect_accounts values (p_business_id,p_account,p_ready)
  on conflict(business_id) do update set ready=excluded.ready
   where connect_accounts.account_id=excluded.account_id;
  if not found then raise exception 'idempotency_conflict';end if;
 end if;
 return (select jsonb_build_object('account',account_id,'ready',ready)
    from private.connect_accounts where business_id=p_business_id);
end;$$;
revoke all on function public.client_connect_account(uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.client_connect_account(uuid,text,boolean) to service_role;
-- Both random ids are required to poll. No contact data or credentials.
create or replace function public.client_checkout_status(p_id uuid,p_request_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('state',case when state='pending' and expires_at<=now() then 'expired' else state end,
  'appointmentId',appointment_id)
 from private.client_checkouts where id=p_id and request_id=p_request_id
$$;
revoke all on function public.client_checkout_status(uuid,uuid) from public,anon,authenticated;
grant execute on function public.client_checkout_status(uuid,uuid) to service_role;
notify pgrst,'reload schema';
commit;
