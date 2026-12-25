begin;
-- 1. A checkout given up frees its slot at once.
-- 2. A refund Stripe gave up can be asked again, never made twice.
-- 3. The customer is told by e-mail when her money goes back.

-- With an intent, only once Stripe has cancelled it (p_cancelled): no payment
-- can then arrive for a slot already let go.
create or replace function public.client_checkout_release(p_id uuid,p_request_id uuid,p_cancelled boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 update private.client_checkouts set state='expired',booking=null
  where id=p_id and request_id=p_request_id and state='pending' and (intent is null or p_cancelled);
 return (select jsonb_build_object('released',state='expired' or state='pending' and expires_at<=now(),
  'account',account_id,'intent',case when state='pending' then intent end)
  from private.client_checkouts where id=p_id and request_id=p_request_id);
end;$$;
revoke all on function public.client_checkout_release(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.client_checkout_release(uuid,uuid,boolean) to service_role;

-- Tries: another idempotency key, and Stripe is asked first what it already
-- returned. Failed references: a late event about them changes nothing.
alter table private.client_checkouts add column if not exists refund_tries int not null default 0,
 add column if not exists failed_refunds text[] not null default '{}';
alter table private.client_balance_payments add column if not exists refund_tries int not null default 0,
 add column if not exists failed_refunds text[] not null default '{}';

create or replace function public.client_refund_retry(p_business_id uuid,p_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not public.has_business_role(p_business_id,array['owner']::public.business_member_role[]) then
  raise exception 'forbidden' using errcode='42501';end if;
 -- The lease is kept: an answer still on its way has five minutes to come.
 update private.client_checkouts set failed_refunds=array_remove(failed_refunds||fee_intent,null),
  refund_tries=refund_tries+1,fee_state=null,fee_intent=null,first_attempt=null
  where id=p_id and business_id=p_business_id and state='refund_due' and fee_state='review';
 if found then return true;end if;
 update private.client_balance_payments set failed_refunds=array_remove(failed_refunds||refund_ref,null),
  refund_tries=refund_tries+1,state='refund_due',refund_ref=null,first_attempt=null
  where id=p_id and business_id=p_business_id and state='review';
 return found;
end;$$;
revoke all on function public.client_refund_retry(uuid,uuid) from public,anon,authenticated;
grant execute on function public.client_refund_retry(uuid,uuid) to authenticated;

create or replace function private.refund_email()
returns trigger language plpgsql security definer set search_path='' as $$
declare a public.appointments; asked jsonb; mail text;
begin
 select * into a from public.appointments where id=new.appointment_id;
 -- No visit: who paid is only known from the request, cleared by this update.
 if new.appointment_id is null then asked:=to_jsonb(old)->'booking';end if;
 mail:=coalesce(a.client_email_snapshot::text,asked->>'email');
 if not private.email_recipient_valid(mail) then return null;end if;
 insert into public.email_events(business_id,client_id,appointment_id,type,recipient_email,payload,dedupe_key)
 values(new.business_id,a.client_id,a.id,'payment_refunded',mail,
  jsonb_build_object('refund',jsonb_strip_nulls(jsonb_build_object('paymentId',new.id,
   'cents',coalesce((to_jsonb(new)->>'refund_amount')::int,new.amount),'paidCents',new.amount,
   'firstName',asked->>'firstName','startsAt',asked->>'startsAt',
   'service',case when a.id is null then (select name from public.services where id=(to_jsonb(new)->>'service_id')::uuid) end))),
  'payment_refunded:'||new.id||':'||extract(epoch from new.refunded_at))
 on conflict(business_id,dedupe_key) do nothing;
 return null;
end;$$;
revoke all on function private.refund_email() from public;
-- Handed over in cash or by transfer: she already has it.
create or replace trigger refund_email after update of state on private.client_checkouts
 for each row when(new.state='refunded' and old.state<>'refunded' and new.refund_method is null) execute function private.refund_email();
create or replace trigger refund_email after update of state on private.client_balance_payments
 for each row when(new.state='refunded' and old.state<>'refunded' and new.refund_method is null) execute function private.refund_email();

create or replace function private.email_deliverable_types()
returns public.email_event_type[] language sql immutable set search_path='' as $$
 select array['booking_confirmation','appointment_reminder','appointment_changed','appointment_cancelled',
  'payment_refunded']::public.email_event_type[]
$$;

create or replace function private.refund_email_obsolete(e public.email_events,a public.appointments,p_now timestamptz)
returns text language sql stable set search_path='' as $$
 select case
  when e.appointment_id is not null and (a.client_email_snapshot is null
   or lower(a.client_email_snapshot::text)<>lower(e.recipient_email::text)) then 'recipient_changed'
  when e.created_at<p_now-private.email_max_age() then 'expired'
  when not exists(select from private.client_checkouts where id=(e.payload#>>'{refund,paymentId}')::uuid and state='refunded')
   and not exists(select from private.client_balance_payments where id=(e.payload#>>'{refund,paymentId}')::uuid and state='refunded')
   then 'refund_withdrawn' end
$$;
revoke all on function private.refund_email_obsolete(public.email_events,public.appointments,timestamptz) from public;

-- One line added to functions otherwise unchanged; stops if they are not
-- the ones expected.
do $$
declare p record; def text;
begin
 for p in select * from (values
  ('private.email_obsolete_reason(public.email_events,public.appointments,text,timestamptz)',
   'if p_appointment.id is null then',
   'if p_email.type = ''payment_refunded'' then
    return private.refund_email_obsolete(p_email, p_appointment, p_now);
  end if;
  if p_appointment.id is null then'),
  ('private.email_outbox_claim_at(timestamptz,integer,integer,integer,uuid)',
   '''notice'', v_email.payload -> ''closure'',',
   '''notice'', v_email.payload -> ''closure'',
      ''refund'', (v_email.payload -> ''refund'') || pg_catalog.jsonb_build_object(
        ''service'', coalesce(v_appointment.service_name_snapshot, v_email.payload #>> ''{refund,service}''),
        ''firstName'', coalesce(v_appointment.client_first_name_snapshot, v_email.payload #>> ''{refund,firstName}''),
        ''localStartsAt'', private.wall_clock(coalesce(v_appointment.starts_at,
          (v_email.payload #>> ''{refund,startsAt}'')::timestamptz), v_business.timezone)),'),
  ('public.client_payment_claim()','''intent'',c.intent,''action''','''intent'',c.intent,''tries'',c.refund_tries,''action'''),
  ('public.client_payment_claim()','''intent'',b.intent,''action''','''intent'',b.intent,''tries'',b.refund_tries,''action'''),
  ('public.client_payment_claim()',' -- Stripe may prune idempotency keys',
   ' -- Paid without a visit: her address is not kept once she was told.
 delete from public.email_events where type=''payment_refunded'' and appointment_id is null
  and status in (''sent'',''failed'',''cancelled'') and created_at<now()-interval ''1 day'';
 -- Stripe may prune idempotency keys'),
  ('public.client_refund_event(text,jsonb)','is distinct from ''eur'' then return ''ignored'';end if;',
   'is distinct from ''eur'' then return ''ignored'';end if;
 -- Failed, then asked again: an old word about it is not about the new one.
 if exists(select from private.client_checkouts where account_id=p_account and intent=pi and ref=any(failed_refunds))
  or exists(select from private.client_balance_payments where account_id=p_account and intent=pi and ref=any(failed_refunds))
  then return ''ignored'';end if;')
 ) v(fn,was,becomes) loop
  def:=pg_get_functiondef(p.fn::regprocedure);
  if position(p.becomes in def)>0 then continue;end if;
  if (length(def)-length(replace(def,p.was,'')))<>length(p.was) then raise exception 'unexpected definition: %',p.fn;end if;
  execute replace(def,p.was,p.becomes);
 end loop;
end$$;
notify pgrst,'reload schema';
commit;
