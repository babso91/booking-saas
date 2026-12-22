# Contrat technique — Devis groupés & multi-prestations (`#210`) — Révision post contre-audit Cloud

> **Statut : contrat révisé après contre-audit Cloud (`a969d8d`).** Aucune migration SQL n’est incluse dans la PR `#210` et aucune entrée de menu n’est exposée tant que Cloud n’a pas attribué le numéro de migration (après `20261228100000`) et que la migration n’est pas posée sur Stage. La PR `#210` ne se fusionne pas avant la pose de cette migration.

## 1. Tables proposées (schéma `private`)

Deux tables dans le schéma `private` (inaccessibles aux rôles `public`, `anon`, `authenticated`, zéro impact sur les tables existantes et les empreintes `tests/upgrade`) :

### `private.group_quotes`

| Colonne                                                            | Type / Contrainte                                                                                                      | Rôle                                                                                                                                                                                                 |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                                                               | `uuid primary key default gen_random_uuid()`                                                                           | Identifiant du devis                                                                                                                                                                                 |
| `business_id`                                                      | `uuid not null references public.businesses(id) on delete cascade`                                                     | Cloisonnement tenant                                                                                                                                                                                 |
| `client_id`                                                        | `uuid` (nullable), `foreign key (client_id, business_id) references public.clients(id, business_id) on delete cascade` | Lien facultatif vers la fiche cliente du même établissement (support effacement RGPD)                                                                                                                |
| `token_hash`                                                       | `text not null unique check (token_hash ~ '^[0-9a-f]{64}$')`                                                           | Empreinte SHA-256 du jeton opaque (le jeton brut n’est jamais stocké)                                                                                                                                |
| `status`                                                           | `text not null default 'sent' check (status in ('sent', 'accepted', 'revoked'))`                                       | État stocké (`expired` calculé dynamiquement)                                                                                                                                                        |
| `title`                                                            | `text not null` (1–120 car.)                                                                                           | Intitulé du devis                                                                                                                                                                                    |
| `client_name`                                                      | `text not null default ''` (≤ 80 car.)                                                                                 | Nom du/de la client(e) (jamais dans l’URL ; effaçable RGPD)                                                                                                                                          |
| `event_date`                                                       | `text not null default ''` (≤ 40 car.)                                                                                 | Date souhaitée                                                                                                                                                                                       |
| `location_note`                                                    | `text not null default ''` (≤ 160 car.)                                                                                | Lieu / conditions de déplacement (effaçable RGPD)                                                                                                                                                    |
| `lines`                                                            | `jsonb not null` (1–30 lignes)                                                                                         | Lignes `{ id, serviceId?, label, quantity (1–50), unitPriceCents (0–10 000 000), unitDurationMinutes (0–1 440), note? }` ; si `serviceId` présent, vérifié dans `public.services` pour `business_id` |
| `discount_percent`                                                 | `integer not null default 0 check (discount_percent between 0 and 90)`                                                 | Remise globale                                                                                                                                                                                       |
| `deposit_mode`                                                     | `text not null default 'none' check (deposit_mode in ('none', 'deposit', 'arrhes'))`                                   | Nature du versement prévu                                                                                                                                                                            |
| `deposit_percent`                                                  | `integer not null default 0 check (deposit_percent between 0 and 100)`                                                 | Pourcentage du versement (`>= 5` si `deposit`/`arrhes`, `= 0` si `none`)                                                                                                                             |
| `subtotal_cents`, `discount_cents`, `total_cents`, `deposit_cents` | `bigint not null check (>= 0 and <= 100000000)`                                                                        | Totaux recalculés côté PostgreSQL en `bigint`, plafonnés à **1 000 000 €** (`100 000 000` centimes)                                                                                                  |
| `total_duration_minutes`                                           | `bigint not null check (>= 0 and <= 2160000)`                                                                          | Durée totale recalculée en `bigint`                                                                                                                                                                  |
| `currency`                                                         | `text not null default 'EUR' check (currency ~ '^[A-Z]{3}$')`                                                          | Devise                                                                                                                                                                                               |
| `notes`                                                            | `text not null default ''` (≤ 500 car.)                                                                                | Notes & conditions (effaçable RGPD)                                                                                                                                                                  |
| `issued_at`                                                        | `timestamptz not null default now()`                                                                                   | Date d’émission                                                                                                                                                                                      |
| `expires_at`                                                       | `timestamptz not null`                                                                                                 | Échéance (`issued_at + validDays`, 1 à 60 jours)                                                                                                                                                     |
| `accepted_at`                                                      | `timestamptz`                                                                                                          | Horodatage d’acceptation client                                                                                                                                                                      |
| `revoked_at`                                                       | `timestamptz`                                                                                                          | Horodatage de retrait par la pro                                                                                                                                                                     |
| `erased_at`                                                        | `timestamptz`                                                                                                          | Horodatage d’effacement RGPD des données personnelles du devis                                                                                                                                       |
| `created_by`                                                       | `uuid`                                                                                                                 | Auteur (`auth.uid()`)                                                                                                                                                                                |
| `request_id`                                                       | `uuid not null`, `unique (business_id, request_id)`                                                                    | Idempotence à la création                                                                                                                                                                            |

Index recommandés :

- `create index group_quotes_business_issued_idx on private.group_quotes (business_id, issued_at desc);`
- `create index group_quotes_business_client_idx on private.group_quotes (business_id, client_id) where client_id is not null;`
- `create index group_quotes_purge_idx on private.group_quotes (status, expires_at, revoked_at);`

### `private.group_quote_accept_log`

- `id bigint generated always as identity primary key`
- `network_key text not null` — calculée via `private.client_hub_network_key(p_client_ip)` où `p_client_ip` est de type **`inet`** (obligatoire : `private.client_hub_network_key` attend `inet`, pas `text`).
- `outcome text not null check (outcome in ('accepted', 'not_found', 'quote_expired', 'invalid_status_transition'))`
- `created_at timestamptz not null default now()`
- Index : `(network_key, created_at desc)` et `(created_at)`.
- Sert à borner **toutes** les tentatives publiques d’acceptation (réussites ET échecs), à **20 tentatives / heure / réseau**, avec purge opportuniste des entrées `> 24 h` (limitée par lot de 100 lignes via `ctid`, même schéma que `offer_code_log`).

## 2. Validations serveur obligatoires (`create_group_quote`)

1. **Rejet explicite des `NULL` et types JSON invalides (point #3 Cloud) :**
   - En SQL, `NULL NOT BETWEEN a AND b` vaut `NULL` (faux) et laisserait passer une clé absente ou nulle jusqu’à une erreur interne.
   - Pour chaque ligne du tableau `lines`, vérifier explicitement `jsonb_typeof(...) = 'number'` et `IS NOT NULL` avant les bornes :
     - `v_qty := (v_line->>'quantity')::integer` → si `v_line->'quantity' IS NULL` ou `jsonb_typeof(v_line->'quantity') <> 'number'` ou `v_qty IS NULL` ou `v_qty NOT BETWEEN 1 AND 50` → `RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_input', HINT = 'lines';`
     - `v_unit_price := (v_line->>'unitPriceCents')::bigint` → si absent / non-nombre / `IS NULL` / `NOT BETWEEN 0 AND 10000000` → `RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_input', HINT = 'lines';`
     - `v_unit_duration := (v_line->>'unitDurationMinutes')::bigint` → si absent / non-nombre / `IS NULL` / `NOT BETWEEN 0 AND 1440` → `RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_input', HINT = 'lines';`
   - Même contrôle `IS NOT NULL` + `jsonb_typeof(...) = 'number'` pour `discountPercent` (`0..90`), `depositPercent` (`0..100`, et `>= 5` si `depositMode <> 'none'`), et `validDays` (`1..60`).
   - Vérifier que chaque valeur numérique est entière (`trunc(val) = val`), sans décimale.
2. **Calculs en `bigint` et plafond anti-débordement (point #4 Cloud) :**
   - Tous les accumulateurs (`v_subtotal_cents`, `v_discount_cents`, `v_total_cents`, `v_deposit_cents`, `v_total_duration_minutes`) et tous les produits intermédiaires (`v_qty::bigint * v_unit_price::bigint`, `(v_subtotal_cents * v_discount_percent::bigint) / 100`) sont calculés en **`bigint`**.
   - **Plafond explicite :** si `v_subtotal_cents > 100000000` (1 000 000 € TTC), rejeter avec `RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'price_too_high', HINT = 'lines';` (code déjà mappé vers `validation_error` dans `src/lib/supabase/errors.ts`).
   - Le schéma Zod côté TypeScript (`src/features/group-quotes/schemas.ts`) applique exactement le même plafond (`MAX_QUOTE_SUBTOTAL_CENTS = 100_000_000`).
3. **Vérification de `client_id` facultatif (point #7 Cloud) :**
   - Si `p_draft->>'clientId'` est fourni (UUID), vérifier l’existence dans `public.clients` pour `p_business_id` :
     - absent → `RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'client_not_found';`
     - `erased_at IS NOT NULL` → `RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'client_erased';`

## 3. Droits, signatures & révocation explicite (points #1, #2 et #5 Cloud)

- Tables :
  ```sql
  revoke all on private.group_quotes, private.group_quote_accept_log from public, anon, authenticated;
  ```
- **Révocation explicite sur chaque fonction** (`from public, anon, authenticated`), conformément au reste du dépôt, toutes `SECURITY DEFINER`, `SET search_path = ''` :
  - `private.assert_group_quotes_access(p_business_id uuid)` :
    - `revoke all on function private.assert_group_quotes_access(uuid) from public, anon, authenticated;`
  - `public.create_group_quote(p_business_id uuid, p_request_id uuid, p_token_hash text, p_draft jsonb)` :
    - `revoke all on function public.create_group_quote(uuid, uuid, text, jsonb) from public, anon, authenticated;`
    - `grant execute on function public.create_group_quote(uuid, uuid, text, jsonb) to authenticated;`
    - Plafond 500 devis / établissement (`quota_exceeded`), verrou transactionnel sur `(business_id, request_id)` pour l’idempotence, vérification de chaque `serviceId` dans `public.services`, recalcul serveur `bigint`.
  - `public.list_group_quotes(p_business_id uuid)` :
    - `revoke all on function public.list_group_quotes(uuid) from public, anon, authenticated;`
    - `grant execute on function public.list_group_quotes(uuid) to authenticated;`
    - Renvoie les 50 derniers devis triés par `issued_at desc`.
  - `public.revoke_group_quote(p_business_id uuid, p_quote_id uuid)` :
    - `revoke all on function public.revoke_group_quote(uuid, uuid) from public, anon, authenticated;`
    - `grant execute on function public.revoke_group_quote(uuid, uuid) to authenticated;`
    - Verrou `FOR UPDATE`, transition atomique `sent` → `revoked` (idempotent si déjà `revoked`, refusé `invalid_status_transition` si `accepted`).
  - `public.erase_group_quote_personal_data(p_business_id uuid, p_quote_id uuid)` :
    - `revoke all on function public.erase_group_quote_personal_data(uuid, uuid) from public, anon, authenticated;`
    - `grant execute on function public.erase_group_quote_personal_data(uuid, uuid) to authenticated;`
    - Permet l’effacement RGPD d’un devis précis (y compris sans `client_id`, pour un prospect non inscrit au CRM).
  - `public.get_public_group_quote(p_token_hash text)` :
    - `revoke all on function public.get_public_group_quote(text) from public, anon, authenticated;`
    - `grant execute on function public.get_public_group_quote(text) to service_role;`
    - Lecture seule par `token_hash` ; lève `P0002 / not_found` uniquement si le jeton n’existe pas.
  - `public.accept_group_quote(p_token_hash text, p_client_ip inet)` (**`p_client_ip` typé `inet`** — point #1 Cloud) :
    - `revoke all on function public.accept_group_quote(text, inet) from public, anon, authenticated;`
    - `grant execute on function public.accept_group_quote(text, inet) to service_role;`
    - **Comptage des échecs dans la limite 20/h (point #2 Cloud) :** adopte exactement le patron de `public.offer_quote` (`20261116100000_offer_quote.sql`) :
      1. Si `p_client_ip IS NOT NULL`, calcule `v_network_key := private.client_hub_network_key(p_client_ip)`, pose `pg_advisory_xact_lock(hashtextextended('group_quote_accept:' || v_network_key, 0))` et compte les lignes des 60 dernières minutes dans `private.group_quote_accept_log`.
      2. Si `count >= 20`, lève `RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'rate_limited';`.
      3. Pour les refus métier (`not_found`, `quote_expired`, `invalid_status_transition`), **ne lève PAS d’exception** afin que l’insertion dans `private.group_quote_accept_log` soit validée (pas de rollback) : la fonction insère la tentative dans le journal, purge au plus 100 lignes `> 24 h`, puis renvoie `jsonb_build_object('ok', false, 'error', '<code_erreur>')`.
      4. En cas de succès (`sent` → `accepted`, ou idempotent si déjà `accepted`), insère dans `private.group_quote_accept_log` et renvoie `jsonb_build_object('ok', true, 'quote', <dto>)`.
      5. Côté serveur Next.js (`src/features/group-quotes/data.ts`), `acceptPublicGroupQuote` convertit `{ ok: false, error }` en `AppException(code)` pour la route `POST /api/public/quotes/[token]/accept`.
- **Surface `anon` : 0 nouvelle fonction** (`tests/integration/schema.test.ts` inchangé).

## 4. Gestion des erreurs côté pages Next.js (point #6 Cloud)

- **`/devis/[token]` (`src/app/(public)/devis/[token]/page.tsx`) :**
  - N’appelle `notFound()` **que** si `error instanceof AppException && error.code === "not_found"` (jeton mal formé ou inconnu).
  - Toute autre erreur (panne base, délai dépassé, erreur interne) est relancée afin de ne jamais déguiser une panne en « devis introuvable ».
- **Liste pro (`/app/quotes`, `src/app/(dashboard)/app/quotes/page.tsx`) :**
  - Ne transforme jamais une erreur de `listGroupQuotes` ou `listServices` en liste vide silencieuse.
  - En cas d’échec de chargement, la page journalise l’erreur côté serveur et passe un état explicite (`quotesLoadError` / `catalogLoadError`) au composant `GroupQuotesStudio`, qui affiche un bandeau `Notice tone="error"` au lieu du texte « Aucun devis enregistré ».

## 5. Durée de vie du jeton, données personnelles & effacement RGPD (point #7 Cloud)

- **Jeton opaque :** 32 octets CSPRNG (`64` hex minuscules dans `/devis/[token]`). Aucune donnée personnelle dans l’URL ni dans les journaux HTTP ; aucune clé secrète partagée (`signing.ts` supprimé).
- **Validité :** choisie par la pro entre **1 et 60 jours** (défaut **14 jours**), traduite en `expires_at` côté PostgreSQL. Dès `status = 'sent' AND expires_at <= now()`, le statut effectif est `expired`.
- **Effacement RGPD des données personnelles (`privacy_erase_client` + `erase_group_quote_personal_data`) :**
  - Champs effacés sur chaque devis concerné :
    - `client_name` → `''`
    - `location_note` → `''`
    - `notes` → `''`
    - dans le JSON `lines` : retrait du champ libre `note` de chaque ligne (conservation de `id`, `serviceId`, `label`, `quantity`, `unitPriceCents`, `unitDurationMinutes`)
    - `erased_at` → `coalesce(erased_at, v_now)`
    - si `status = 'sent'` : passage en `status = 'revoked', revoked_at = coalesce(revoked_at, v_now)` pour empêcher toute acceptation après effacement.
  - Champs conservés (non personnels, nécessaires à l’historique/comptabilité d’un devis accepté) : `id`, `business_id`, `status`, `title` (intitulé prestation), montants (`subtotal_cents`, `discount_cents`, `total_cents`, `deposit_cents`, `currency`), `total_duration_minutes`, horodatages (`issued_at`, `expires_at`, `accepted_at`, `revoked_at`, `erased_at`).
  - **Intégration dans `public.privacy_erase_client(p_business_id, p_client_id, p_expected_version)` :** mettre à jour `private.group_quotes` pour `where business_id = p_business_id and client_id = p_client_id` avec les règles ci-dessus, dans la même transaction que l’effacement des rendez-vous et notes.
  - **Cas sans `client_id` (prospect hors CRM) :** la RPC pro `public.erase_group_quote_personal_data(p_business_id, p_quote_id)` applique exactement le même effacement ciblé sur un devis individuel.

## 6. Rétention / purge & décisions produit en attente de Babso

### Rétention proposée par Cloud (en attente de validation par Babso)

- **Devis `expired` ou `revoked` :** purge automatique après **12 mois** (après `expires_at` pour les expirés, après `revoked_at` pour les retirés).
- **Devis `accepted` :** conservés (preuve d’accord ; les données personnelles restent effaçables sur demande RGPD selon § 5).

### Deux choix produit ouverts pour Babso (non codés avant sa décision)

1. **Notification de la pro à l’acceptation d’un devis :** aujourd’hui, l’acceptation est enregistrée en base mais rien ne prévient activement la pro (e-mail, notification dans l’agenda/app…). À trancher par Babso avant implémentation.
2. **Mentions légales du devis :** affichage des mentions réglementaires (SIRET, adresse professionnelle, régime de TVA / franchise en base art. 293 B du CGI, mention « Devis gratuit » / conditions). À trancher par Babso avant implémentation.

## 7. Écarts hors lot

- Pas d’encaissement en ligne des arrhes/acompte dans ce lot (couvert par Stripe Connect `#196`).
- Pas de blocage automatique de créneau agenda dans ce lot.
- Pas d’entrée de menu dans la barre de navigation tant que la migration n’est pas posée sur Stage.
