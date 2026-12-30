begin;
-- Payouts are decided by Higani: only what no visit to come, and no refund on
-- its way, may still ask back.
alter table private.connect_accounts add column if not exists checked_at timestamptz;

create or replace function public.client_payout_claim()
returns jsonb language plpgsql security definer set search_path='' as $$
declare k private.connect_accounts;
begin
 -- Every account, once a day, ready or not: Stripe may change its mind.
 update private.connect_accounts set checked_at=now() where business_id=(
  select business_id from private.connect_accounts
  where checked_at is null or checked_at<now()-interval '20 hours'
  order by checked_at nulls first limit 1 for update skip locked) returning * into k;
 if not found then return null;end if;
 -- unheard: asked for, never announced. Mostly given up, but the server asks
 -- Stripe before any payout, in case its signed event was lost.
 return jsonb_build_object('businessId',k.business_id,'account',k.account_id,'unheard',
  (select coalesce(jsonb_agg(u.intent),'[]') from (
    select c.intent from private.client_checkouts c where c.account_id=k.account_id and c.event_id is null
     and c.rule->>'mode'='deposit' and c.state in ('pending','expired') and c.created_at>now()-interval '30 days'
    union all select b.intent from private.client_balance_payments b where b.account_id=k.account_id
     and b.event_id is null and b.state='pending' and b.created_at>now()-interval '30 days') u
   where u.intent is not null),'held',
  (select coalesce(sum(case when c.state='refund_due' then coalesce(c.refund_amount,c.amount) else c.amount end),0)
   from private.client_checkouts c left join public.appointments a on a.id=c.appointment_id
   where c.account_id=k.account_id and c.rule->>'mode'='deposit'
    and (c.state='refund_due' or c.state='confirmed' and a.status<>'cancelled' and a.ends_at>now()))
  +(select coalesce(sum(b.amount),0)
   from private.client_balance_payments b join public.appointments a on a.id=b.appointment_id
   where b.account_id=k.account_id and (b.state in ('refund_due','refunding','review')
    or b.state='paid' and a.status<>'cancelled' and a.ends_at>now())));
end;$$;
revoke all on function public.client_payout_claim() from public,anon,authenticated;
grant execute on function public.client_payout_claim() to service_role;

-- Higani now takes a small margin, set by the server when it asks for the
-- payment. A ceiling rather than the rate: a payment under way when the rate
-- changes must still be booked.
create or replace function private.platform_fee_plausible(p_object jsonb)
returns boolean language sql immutable set search_path='' as $$
 select coalesce((p_object->>'application_fee_amount')::int,0) between 0 and (p_object->>'amount')::int/20
$$;
revoke all on function private.platform_fee_plausible(jsonb) from public,anon,authenticated;

-- As in 20270105100000 and 20270104100000, except that margin.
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
    or not private.platform_fee_plausible(p_object)))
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
  or not private.platform_fee_plausible(p_object)
  or p_object->'livemode' is distinct from to_jsonb(b.livemode)
 then return 'ignored';end if;
 if b.event_id is not null then return b.state;end if;
 update private.client_balance_payments set event_id=p_event,paid_at=now(),
  state=case when b.amount=(select amount from private.balance_payable(b.appointment_id)) then 'paid' else 'refund_due' end
 where id=b.id returning state into b.state;
 return b.state;
end;$$;
commit;
