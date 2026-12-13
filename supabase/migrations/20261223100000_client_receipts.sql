begin;
-- Customer documents, independent from SaaS platform billing.
create table if not exists private.receipt_issuers(
 business_id uuid primary key references public.businesses on delete cascade,
 legal_name text not null check(length(btrim(legal_name)) between 1 and 150),
 address text not null check(length(btrim(address)) between 1 and 240),
 siren text not null check(siren ~ '^[0-9]{9}$'),
 vat_rate int not null check(vat_rate in (0,210,550,1000,2000)),
 vat_number text, legal_details text not null check(length(btrim(legal_details)) between 1 and 240),
 check((vat_rate=0 and vat_number is null) or
  (vat_rate>0 and vat_number is not null and vat_number ~ '^FR[A-Z0-9]{2}[0-9]{9}$' and right(vat_number,9)=siren))
);
-- Consent is separate from billing details, including on an existing installation.
alter table private.receipt_issuers add column if not exists enabled boolean not null default false;
create table if not exists private.receipt_buyers(
 business_id uuid not null, client_id uuid primary key, full_name text not null check(length(btrim(full_name)) between 1 and 150),
 address text not null check(length(btrim(address)) between 1 and 240),
 foreign key(client_id,business_id) references public.clients(id,business_id) on delete cascade
);
create table if not exists private.receipt_counters(
 business_id uuid primary key references public.businesses on delete cascade, last_number bigint not null
);
create table if not exists private.client_documents(
 id uuid primary key default gen_random_uuid(), business_id uuid not null,
 appointment_id uuid not null, client_id uuid not null,
 kind text not null check(kind in ('deposit','visit')), issued_at timestamptz not null,
 serial bigint, payload jsonb not null, pdf bytea,
 attempts int not null default 0, lease uuid, retry_at timestamptz not null default now(),
 unique(appointment_id,kind), unique(business_id,serial),
 foreign key(appointment_id,business_id) references public.appointments(id,business_id) on delete cascade
);
create index if not exists client_documents_pending on private.client_documents(retry_at,id) where pdf is null and attempts<5;
revoke all on private.receipt_issuers,private.receipt_buyers,private.receipt_counters,private.client_documents from public,anon,authenticated;

-- The professional explicitly opts into B2C invoicing. No seller, buyer,
-- tax number or payment is inferred from free text or from an email.
create or replace function public.receipt_profile(p_business_id uuid,p_profile jsonb,p_client_id uuid default null)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.has_business_role(p_business_id,array['owner']::public.business_member_role[]) then
  raise exception 'forbidden' using errcode='42501';end if;
 if p_profile->'verified' is distinct from 'true'::jsonb then raise exception 'invalid_input' using errcode='22023';end if;
 if p_client_id is not null then
  if not exists(select from public.clients where id=p_client_id and business_id=p_business_id) then
   raise exception 'forbidden' using errcode='42501';end if;
  insert into private.receipt_buyers values(p_business_id,p_client_id,btrim(p_profile->>'name'),btrim(p_profile->>'address'))
  on conflict(client_id) do update set full_name=excluded.full_name,address=excluded.address
   where receipt_buyers.business_id=p_business_id;
  if not found then raise exception 'forbidden' using errcode='42501'; end if;
 elsif p_profile->'enabled'='false'::jsonb then
  update private.receipt_issuers set enabled=false where business_id=p_business_id;
 else
  insert into private.receipt_issuers(business_id,legal_name,address,siren,vat_rate,vat_number,legal_details,enabled)
  values(p_business_id,btrim(p_profile->>'name'),btrim(p_profile->>'address'),
   p_profile->>'siren',(p_profile->>'vatRateBps')::int,p_profile->>'vatNumber',btrim(p_profile->>'details'),
   coalesce(p_profile->'enabled'='true'::jsonb,false))
  on conflict(business_id) do update set legal_name=excluded.legal_name,address=excluded.address,
    siren=excluded.siren,vat_number=excluded.vat_number,vat_rate=excluded.vat_rate,legal_details=excluded.legal_details,
    enabled=case when p_profile->'enabled'='true'::jsonb then true else receipt_issuers.enabled end;
 end if;
end;$$;

create or replace function public.receipt_settings(p_business_id uuid,p_client_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare issuer private.receipt_issuers; buyer private.receipt_buyers; client_name text;
begin
 if not public.has_business_role(p_business_id,array['owner']::public.business_member_role[]) then
  raise exception 'forbidden' using errcode='42501';end if;
 select * into issuer from private.receipt_issuers where business_id=p_business_id;
 if p_client_id is not null then
  select btrim(concat_ws(' ',first_name,last_name)) into client_name from public.clients
   where id=p_client_id and business_id=p_business_id;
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

create or replace function private.capture_client_document()
returns trigger language plpgsql security definer set search_path='' as $$
declare
 a public.appointments; issuer private.receipt_issuers; buyer private.receipt_buyers;
 biz public.businesses; doc_kind text; amount int:=0; paid_on timestamptz; live boolean;
 advance_label text; num bigint; stamp timestamptz; doc jsonb; using_pack boolean:=false;
begin
 if tg_table_name='client_checkouts' then
  if new.state<>'confirmed' or new.rule->>'mode' is distinct from 'deposit'
    or new.paid_at is null or new.event_id is null or new.intent is null then return new;end if;
  select * into strict a from public.appointments where id=new.appointment_id and business_id=new.business_id;
  if a.client_id is distinct from new.bound_client then return new;end if;
  doc_kind:='deposit'; amount:=new.amount;paid_on:=new.paid_at;
  live:=new.livemode; advance_label:=new.rule->>'label';
 else
  if new.status<>'completed' or (tg_op='UPDATE' and old.status='completed') then return new;end if;
  select * into issuer from private.receipt_issuers where business_id=new.business_id for share;
  if issuer.enabled is not true then return new;end if;
  a:=new;doc_kind:='visit';
  -- Read the immutable deposit proof, never the current tariff or a card setup.
  select (payload->>'advance')::int,(payload->>'paidAt')::timestamptz,
   (payload->>'live')::boolean,payload->>'advanceLabel'
   into amount,paid_on,live,advance_label from private.client_documents
   where appointment_id=a.id and client_id=a.client_id and kind='deposit';
  amount:=coalesce(amount,0);
  if to_regclass('private.session_debits') is not null then
   execute 'select exists(select from private.session_debits where appointment_id=$1)' into using_pack using a.id;
  end if;
 end if;
 if exists(select from private.client_documents where appointment_id=a.id and kind=doc_kind) then return new;end if;
 select * into strict biz from public.businesses where id=a.business_id;
 if doc_kind='deposit' then
  select * into issuer from private.receipt_issuers where business_id=a.business_id and enabled;
 end if;
 if issuer.enabled then
  select * into buyer from private.receipt_buyers where client_id=a.client_id and business_id=a.business_id;
 end if;
 -- A completed visit alone never proves that money changed hands.
 if doc_kind='visit' and not using_pack and a.currency='EUR' and issuer.business_id is not null
   and buyer.client_id is not null and (amount=0 or live is true) and amount<=a.price_cents_snapshot then
  insert into private.receipt_counters values(a.business_id,1)
  on conflict(business_id) do update set last_number=receipt_counters.last_number+1 returning last_number into num;
 end if;
 stamp:=clock_timestamp();
 doc:=jsonb_build_object('kind',doc_kind,'number',num,'issued',stamp,'timezone',biz.timezone,
   'business',biz.name,'buyer',coalesce(buyer.full_name,nullif(btrim(concat_ws(' ',a.client_first_name_snapshot,a.client_last_name_snapshot)),'')),
   'buyerAddress',case when num is not null then buyer.address end,'issuer',case when issuer.business_id is not null then to_jsonb(issuer)-'business_id'-'enabled' end,
   'service',a.service_name_snapshot,'startsAt',a.starts_at,'total',a.price_cents_snapshot,'currency',a.currency,
   'advance',amount,'paidAt',paid_on,'advanceLabel',advance_label,'live',live,'package',using_pack);
 insert into private.client_documents(business_id,appointment_id,client_id,kind,issued_at,serial,payload)
 values(a.business_id,a.id,a.client_id,doc_kind,stamp,num,doc);
 return new;
end;$$;
revoke all on function private.capture_client_document() from public,anon,authenticated;
create or replace trigger visit_document after insert or update of status on public.appointments
 for each row when(new.status='completed') execute function private.capture_client_document();
do $$begin
 if to_regclass('private.client_checkouts') is not null then
  execute 'create or replace trigger deposit_document after update of state on private.client_checkouts
   for each row when(new.state=''confirmed'') execute function private.capture_client_document()';
 end if;
end;$$;

-- PDF rendering is not part of booking. A failed renderer cannot roll back a payment.
create or replace function public.client_document_claim()
returns jsonb language sql security definer set search_path='' as $$
 with next_row as (select id from private.client_documents
  where pdf is null and retry_at<=clock_timestamp() and attempts<5
  order by retry_at,id for update skip locked limit 1)
 update private.client_documents d set lease=gen_random_uuid(),attempts=d.attempts+1,retry_at=now()+interval '5 minutes'
 from next_row n where d.id=n.id returning jsonb_build_object('id',d.id,'lease',d.lease,'payload',d.payload)
$$;
create or replace function public.client_document_store(p_id uuid,p_lease uuid,p_base64 text)
returns boolean language plpgsql security definer set search_path='' as $$
declare content bytea;
begin
 if p_base64 is null or length(p_base64)>1400000 then raise exception 'invalid_input';end if;
 content:=decode(p_base64,'base64');
 if substring(content from 1 for 5)<>convert_to('%PDF-','UTF8') then raise exception 'invalid_input';end if;
 update private.client_documents set pdf=content,lease=null where id=p_id and lease=p_lease and pdf is null;
 return found;
end;$$;

create or replace function private.read_client_document(p_business_id uuid,p_appointment_id uuid,p_kind text)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',d.id,'kind',d.kind,'base64',replace(encode(d.pdf,'base64'),E'\n',''),
   'state',case when d.pdf is not null then 'ready' when d.attempts>=5 and d.retry_at<=now() then 'review' else 'pending' end)
 from private.client_documents d join public.appointments a on a.business_id=d.business_id and a.id=d.appointment_id
 where d.business_id=p_business_id and d.appointment_id=p_appointment_id and d.kind=p_kind and d.client_id=a.client_id
$$;
revoke all on function private.read_client_document(uuid,uuid,text) from public,anon,authenticated;
create or replace function public.receipt_read(p_business_id uuid,p_appointment_id uuid,p_kind text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not public.has_business_role(p_business_id,array['owner','admin']::public.business_member_role[]) then
   raise exception 'forbidden' using errcode='42501';end if;
 return private.read_client_document(p_business_id,p_appointment_id,p_kind);
end;$$;
-- Metadata only. Reading the file checks the appointment and permissions again.
create index if not exists client_documents_by_customer on private.client_documents(business_id,client_id,issued_at desc,id);
create or replace function public.receipt_history(p_business_id uuid,p_client_id uuid,p_offset int default 0)
returns table(document_id uuid,appointment_id uuid,kind text,issued_at timestamptz,serial bigint,state text)
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.has_business_role(p_business_id,array['owner']::public.business_member_role[]) then
  raise exception 'forbidden' using errcode='42501';end if;
 return query select d.id,d.appointment_id,d.kind,d.issued_at,d.serial,
  case when d.pdf is not null then 'ready' when d.attempts>=5 and d.retry_at<=now() then 'review' else 'pending' end
 from private.client_documents d join public.appointments a on a.business_id=d.business_id and a.id=d.appointment_id
 where d.business_id=p_business_id and d.client_id=p_client_id and d.client_id=a.client_id
 order by d.issued_at desc,d.id limit 11 offset greatest(p_offset,0);
end;$$;
revoke all on function public.receipt_history(uuid,uuid,int) from public,anon,authenticated;
grant execute on function public.receipt_history(uuid,uuid,int) to authenticated;
create or replace function public.client_hub_receipt(p_session_token text,p_business_id uuid,p_appointment_id uuid,p_kind text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform public.client_hub_appointment(p_session_token,p_business_id,p_appointment_id);
 return private.read_client_document(p_business_id,p_appointment_id,p_kind);
end;$$;
revoke all on function public.receipt_profile(uuid,jsonb,uuid),public.receipt_read(uuid,uuid,text),
 public.client_document_claim(),public.client_document_store(uuid,uuid,text),public.client_hub_receipt(text,uuid,uuid,text)
 from public,anon,authenticated;
grant execute on function public.receipt_profile(uuid,jsonb,uuid),public.receipt_read(uuid,uuid,text) to authenticated;
grant execute on function public.client_document_claim(),public.client_document_store(uuid,uuid,text),
 public.client_hub_receipt(text,uuid,uuid,text) to service_role;
notify pgrst,'reload schema';
commit;
