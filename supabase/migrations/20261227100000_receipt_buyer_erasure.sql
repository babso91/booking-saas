begin;
-- Only the editable buyer profile belongs to the CRM. Issued documents,
-- their frozen payloads, counters and the business settings are independent.
create or replace function private.erase_receipt_buyer()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from private.receipt_buyers b
    where b.business_id = new.business_id and b.client_id = new.id;
  return new;
end;
$$;
revoke all on function private.erase_receipt_buyer() from public, anon, authenticated;

create or replace trigger clients_erase_receipt_buyer
  after update of erased_at on public.clients
  for each row when (old.erased_at is null and new.erased_at is not null)
  execute function private.erase_receipt_buyer();

-- receipt_profile uses INSERT ... ON CONFLICT. Lock the client BEFORE the
-- conflict check, in the same order as privacy_erase_client. FOR SHARE
-- conflicts even with a non-key change to erased_at. After a wait the
-- predicate is rechecked, including for submissions from an old form.
create or replace function private.require_active_receipt_buyer()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.clients c
    where c.id = new.client_id and c.business_id = new.business_id
      and c.erased_at is null
    for share;
  if not found then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.require_active_receipt_buyer() from public, anon, authenticated;

create or replace trigger receipt_buyers_require_active_client
  before insert or update on private.receipt_buyers
  for each row execute function private.require_active_receipt_buyer();

-- Same owner-only contract as 20261223. Treat erased, missing and
-- out-of-business clients identically, even for an old direct link.
create or replace function public.receipt_settings(p_business_id uuid,p_client_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare issuer private.receipt_issuers; buyer private.receipt_buyers; client_name text;
begin
 if not public.has_business_role(p_business_id,array['owner']::public.business_member_role[]) then
  raise exception 'forbidden' using errcode='42501';end if;
 select * into issuer from private.receipt_issuers where business_id=p_business_id;
 if p_client_id is not null then
  select btrim(concat_ws(' ',first_name,last_name)) into client_name from public.clients
   where id=p_client_id and business_id=p_business_id and erased_at is null;
  if not found then raise exception 'forbidden' using errcode='42501';end if;
  select * into buyer from private.receipt_buyers where business_id=p_business_id and client_id=p_client_id;
  return jsonb_build_object('enabled',coalesce(issuer.enabled,false),'clientName',client_name,
    'name',buyer.full_name,'address',buyer.address);
 end if;
 return jsonb_build_object('enabled',coalesce(issuer.enabled,false),'name',issuer.legal_name,
   'address',issuer.address,'siren',issuer.siren,'vatRateBps',issuer.vat_rate,
   'vatNumber',issuer.vat_number,'details',issuer.legal_details);
end;$$;
revoke all on function public.receipt_settings(uuid,uuid) from public,anon,authenticated;
grant execute on function public.receipt_settings(uuid,uuid) to authenticated;

-- Historical profiles left behind by erasure before the triggers existed.
-- Inventory and approve the affected count before applying this migration.
delete from private.receipt_buyers b
using public.clients c
where c.id = b.client_id and c.business_id = b.business_id
  and c.erased_at is not null;
commit;
