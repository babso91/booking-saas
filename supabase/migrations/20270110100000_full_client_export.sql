begin;
-- Her right of access (20261121140000), completed with what a business has
-- come to hold since: home addresses, money paid, receipts, quotes, packages,
-- gift cards, booking requests, text messages, changes she made herself.
-- Never the code of a gift card (whoever has it can spend it), nor who
-- offered it: that is another person.
create or replace function private.privacy_export_later_data(p_business_id uuid,p_client_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 with visits as (select * from public.appointments where business_id=p_business_id and client_id=p_client_id),
 addresses as (select private.privacy_own_addresses(p_business_id,p_client_id) as own)
 select jsonb_build_object(
 'homeVisits',coalesce((select jsonb_agg(jsonb_build_object('startsAt',v.starts_at,'address',v.service_address,
   'postalCode',v.service_postal_code,'city',v.service_city,'latitude',v.service_lat,'longitude',v.service_lng,
   'accessNotes',v.access_notes,'travelFeeCents',v.travel_fee_cents_snapshot) order by v.starts_at)
  from visits v where v.service_address is not null or v.service_postal_code is not null or v.access_notes is not null),'[]'),
 'onlinePayments',coalesce((select jsonb_agg(jsonb_build_object('startsAt',m.starts_at,'type',m.label,'amountCents',m.amount,
   'currency','EUR','state',m.state,'paidAt',m.paid_at,'refundedCents',case when m.refunded_at is not null then m.back end,
   'refundedAt',m.refunded_at,'refundMethod',m.refund_method,'test',m.live is false) order by m.starts_at,m.paid_at)
  from(select v.starts_at,c.rule->>'label' as label,c.amount,case when c.rule->>'mode'='card_hold' and c.state='confirmed'
    then coalesce('fee_'||c.fee_state,'card_kept') else c.state end as state,
    case when c.rule->>'mode'='card_hold' then case when c.fee_state='paid' then c.first_attempt end else c.paid_at end as paid_at,
    coalesce(c.refund_amount,c.amount) as back,c.refunded_at,c.refund_method,c.livemode as live
   from private.client_checkouts c join visits v on v.id=c.appointment_id
   union all
   select v.starts_at,'balance',b.amount,b.state,b.paid_at,b.amount,b.refunded_at,b.refund_method,b.livemode
   from private.client_balance_payments b join visits v on v.id=b.appointment_id where b.state<>'pending') m),'[]'),
 'moneyReceived',coalesce((select jsonb_agg(jsonb_build_object('day',r.day,'type',r.kind,'amountCents',r.amount,
   'currency',r.currency,'method',r.method,'label',r.label,'corrected',r.corrects is not null
   or exists(select from private.money_received x where x.corrects=r.id)) order by r.recorded_at)
  from private.money_received r join visits v on v.id=r.appointment_id where r.business_id=p_business_id),'[]'),
 'receipts',coalesce((select jsonb_agg(d.payload order by d.issued_at) from private.client_documents d
  where d.business_id=p_business_id and d.client_id=p_client_id),'[]'),
 'receiptBuyer',(select jsonb_build_object('fullName',b.full_name,'address',b.address) from private.receipt_buyers b
  where b.business_id=p_business_id and b.client_id=p_client_id),
 'quotes',coalesce((select jsonb_agg(jsonb_build_object('status',q.status,'title',q.title,'clientName',q.client_name,
   'eventDate',q.event_date,'location',q.location_note,'lines',q.lines,'discountPercent',q.discount_percent,
   'totalCents',q.total_cents,'depositCents',q.deposit_cents,'currency',q.currency,'notes',q.notes,
   'issuedAt',q.issued_at,'expiresAt',q.expires_at,'acceptedAt',q.accepted_at,'withdrawnAt',q.revoked_at) order by q.issued_at)
  from private.group_quotes q where q.business_id=p_business_id and q.client_id=p_client_id),'[]'),
 'packages',coalesce((select jsonb_agg(jsonb_build_object('title',k.title,'sessions',k.sessions,'remaining',k.remaining,
   'createdAt',k.created_at,'used',coalesce((select jsonb_agg(jsonb_build_object('startsAt',s.starts_at,
    'debitedAt',s.debited_at,'creditedAt',s.credited_at) order by s.debited_at) from private.session_debits s
    where s.package_id=k.id),'[]')) order by k.created_at)
  from private.session_packages k where k.business_id=p_business_id and k.client_id=p_client_id),'[]'),
 'giftCards',coalesce((select jsonb_agg(jsonb_build_object('recipientName',g.recipient_name,'recipientEmail',g.recipient_email,
   'message',g.personal_message,'initialCents',g.initial_amount_cents,'remainingCents',g.remaining_amount_cents,
   'currency',g.currency,'status',g.status,'expiresAt',g.expires_at,'createdAt',g.created_at) order by g.created_at)
  from public.gift_cards g,addresses where g.business_id=p_business_id
   and private.canonical_email(g.recipient_email)=any(own)),'[]'),
 'bookingRequests',coalesce((select jsonb_agg(jsonb_build_object('status',r.status,'service',r.service_name_snapshot,
   'requestedStartsAt',r.requested_starts_at,'firstName',r.client_first_name,'lastName',r.client_last_name,
   'email',r.client_email,'phone',r.client_phone,'project',r.project_brief,'answer',r.pro_response_note,
   'declineReason',r.decline_reason,'photos',(select count(*) from public.booking_request_photos p where p.booking_request_id=r.id),
   'createdAt',r.created_at) order by r.created_at)
  from public.booking_requests r,addresses where r.business_id=p_business_id and (
   r.appointment_id is null and private.canonical_email(r.client_email)=any(own)
   or exists(select from visits v where v.id=r.appointment_id))),'[]'),
 'textMessages',coalesce((select jsonb_agg(jsonb_build_object('type',o.kind,'state',o.state,'createdAt',o.created_at,
   'finishedAt',o.finished_at) order by o.created_at)
  from public.sms_outbox o join visits v on v.id=o.appointment_id),'[]'),
 'ownChanges',coalesce((select jsonb_agg(jsonb_build_object('type',h.kind,'fromStartsAt',h.from_starts_at,
   'toStartsAt',h.to_starts_at,'at',h.occurred_at) order by h.occurred_at)
  from private.hub_appointment_changes h join visits v on v.id=h.appointment_id where h.business_id=p_business_id),'[]'))
$$;
revoke all on function private.privacy_export_later_data(uuid,uuid) from public;

do $$
declare def text:=pg_get_functiondef('public.privacy_export_client(uuid,uuid)'::regprocedure);
 was text:='return v_export || pg_catalog.jsonb_build_object(';
begin
 if position('privacy_export_later_data' in def)>0 then return;end if;
 if position(was in def)=0 then raise exception 'privacy_export_client changed';end if;
 -- After its own checks: forbidden, client_not_found.
 execute replace(def,was,'return v_export || private.privacy_export_later_data(p_business_id, p_client_id) || pg_catalog.jsonb_build_object(');
end$$;
commit;
