-- Formulations (03/12) : comment ses clients sont nommés, et comment l'app
-- s'adresse à la pro. Ces deux choix ne servent qu'aux phrases affichées.

-- « client » ou « cliente », choisi par l'établissement (propriétaire ou
-- admin, sous les règles existantes de business_settings).
alter table public.business_settings
  add column client_term text not null default 'client'
    check (client_term in ('client', 'cliente'));

-- Les établissements déjà là lisaient tout au féminin : rien ne change pour eux.
update public.business_settings set client_term = 'cliente';

-- Comment l'app s'adresse à elle ou à lui ; null : tournures sans accord.
-- Donnée personnelle, lue et écrite par son seul titulaire (règles de profiles).
alter table public.profiles
  add column address_form text
    check (address_form in ('feminine', 'masculine', 'neutral'));
