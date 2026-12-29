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
 -- A payment not announced yet is not counted: Stripe keeps new money
 -- unavailable for days, its signed event comes well before.
 return jsonb_build_object('businessId',k.business_id,'account',k.account_id,'held',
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
commit;
