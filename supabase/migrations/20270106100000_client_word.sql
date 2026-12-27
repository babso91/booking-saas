-- Le mot du ou de la pro pour les personnes qui réservent (24/12) : « client »,
-- « cliente » (20261203090000_wording_choices), ou le sien : « élève »,
-- « membre »… Le pluriel et le genre voyagent avec lui, le français ne les
-- devine pas toujours. Le choix déjà enregistré de chacun est gardé.

alter table public.business_settings
  drop constraint business_settings_client_term_check,
  add column client_term_plural text not null default 'clients',
  add column client_term_feminine boolean not null default false;

update public.business_settings
set client_term_plural = 'clientes', client_term_feminine = true
where client_term = 'cliente';

-- Affiché sur ses pages publiques : court, sans chiffre, balise ni saut de ligne.
alter table public.business_settings
  add constraint business_settings_client_term_check check (
    char_length(client_term) between 2 and 20
    and char_length(client_term_plural) between 2 and 20
    and (client_term || client_term_plural) !~ '[[:cntrl:][:digit:]<>]'
  );

-- Le pluriel, seul, pour ses pages publiques (« Avis des élèves »). À part :
-- get_public_business change aussi dans 20270101100000_client_phone.
create function public.get_public_clients_word(p_slug text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select st.client_term_plural
  from public.business_settings st
  where st.business_id = private.business_id_by_slug(p_slug);
$$;
revoke all on function public.get_public_clients_word(text) from public;
grant execute on function public.get_public_clients_word(text) to anon, authenticated, service_role;
