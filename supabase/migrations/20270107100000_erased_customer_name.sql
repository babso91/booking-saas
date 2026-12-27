-- « Cliente effacée » supposait une femme : Higani sert tout le monde (24/12).
-- Le texte devient « Personne effacée », à venir comme déjà écrit.
do $$
declare
  v_function regprocedure;
  v_client record;
begin
  -- In the functions that write or check it, whatever their version: only
  -- this text changes (security, settings and rights are kept).
  for v_function in
    select p.oid::regprocedure from pg_catalog.pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and p.prosrc like '%Cliente effacée%'
  loop
    execute pg_catalog.replace(
      pg_catalog.pg_get_functiondef(v_function), 'Cliente effacée', 'Personne effacée'
    );
  end loop;

  -- Customers already erased, recognised by more than the text: someone may
  -- bear any name. Their snapshots only change under this setting.
  for v_client in
    select c.id, c.business_id from public.clients c
    where c.erased_at is not null and c.first_name = 'Cliente effacée'
  loop
    perform pg_catalog.set_config('booking.erasing_client', v_client.id::text, true);
    update public.appointments a
    set client_first_name_snapshot = 'Personne effacée'
    where a.business_id = v_client.business_id
      and a.client_id = v_client.id
      and a.client_first_name_snapshot = 'Cliente effacée';
    update public.email_events e
    set payload = e.payload || '{"client_first_name": "Personne effacée"}'
    where e.business_id = v_client.business_id
      and e.client_id = v_client.id
      and e.payload ->> 'client_first_name' = 'Cliente effacée';
  end loop;
  perform pg_catalog.set_config('booking.erasing_client', '', true);

  update public.clients set first_name = 'Personne effacée'
  where erased_at is not null and first_name = 'Cliente effacée';
  update public.booking_requests set client_first_name = 'Personne effacée'
  where client_email = 'adresse-effacee' and client_first_name = 'Cliente effacée';
  update public.crm_import_rows set display_name = 'Personne effacée'
  where row_digest = 'effacee-' || row_number and display_name = 'Cliente effacée';
  update public.gift_cards set recipient_name = 'Personne effacée'
  where recipient_email is null and personal_message is null
    and recipient_name = 'Cliente effacée';
end;
$$;
