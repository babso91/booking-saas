# Contrat technique — Devis groupes & multi-prestations (`#210`) — Proposition pour validation Cloud

> **Statut : proposition de contrat uniquement.** Aucune migration SQL n’est incluse dans la PR `#210` et aucune entrée de menu n’est exposée tant que ce contrat n’est pas validé par Cloud et posé lors d’une prochaine pose groupée.

## 1. Tables proposées (schéma `private`)

Deux tables dans le schéma `private` (inaccessibles aux rôles `public`, `anon`, `authenticated`, zéro impact sur les tables existantes et les empreintes `tests/upgrade`) :

### `private.group_quotes`

| Colonne                                                                                      | Type / Contrainte                                                                | Rôle                                                                                                                                                                                         |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                                                                                         | `uuid primary key default gen_random_uuid()`                                     | Identifiant du devis                                                                                                                                                                         |
| `business_id`                                                                                | `uuid not null references public.businesses(id) on delete cascade`               | Cloisonnement tenant                                                                                                                                                                         |
| `token_hash`                                                                                 | `text not null unique check (token_hash ~ '^[0-9a-f]{64}$')`                     | Empreinte SHA-256 du jeton opaque (le jeton brut n’est jamais stocké)                                                                                                                        |
| `status`                                                                                     | `text not null default 'sent' check (status in ('sent', 'accepted', 'revoked'))` | État stocké (`expired` calculé dynamiquement)                                                                                                                                                |
| `title`                                                                                      | `text not null` (1–120 car.)                                                     | Intitulé du devis                                                                                                                                                                            |
| `client_name`                                                                                | `text not null default ''` (≤ 80 car.)                                           | Nom du/de la client(e) (jamais dans l’URL)                                                                                                                                                   |
| `event_date`                                                                                 | `text not null default ''` (≤ 40 car.)                                           | Date souhaitée                                                                                                                                                                               |
| `location_note`                                                                              | `text not null default ''` (≤ 160 car.)                                          | Lieu / conditions de déplacement                                                                                                                                                             |
| `lines`                                                                                      | `jsonb not null` (1–30 lignes)                                                   | Lignes `{ id, serviceId?, label, quantity (1–50), unitPriceCents (0–10M), unitDurationMinutes (0–1440), note? }` ; si `serviceId` présent, vérifié dans `public.services` pour `business_id` |
| `discount_percent`                                                                           | `integer not null default 0` (0–90)                                              | Remise globale                                                                                                                                                                               |
| `deposit_mode`                                                                               | `text not null default 'none'` (`none` / `deposit` / `arrhes`)                   | Nature du versement prévu                                                                                                                                                                    |
| `deposit_percent`                                                                            | `integer not null default 0` (0–100 ; ≥ 5 si `deposit`/`arrhes`)                 | Pourcentage du versement                                                                                                                                                                     |
| `subtotal_cents`, `discount_cents`, `total_cents`, `deposit_cents`, `total_duration_minutes` | `integer not null check (>= 0)`                                                  | Totaux recalculés côté PostgreSQL                                                                                                                                                            |
| `currency`                                                                                   | `text not null default 'EUR'` (`^[A-Z]{3}$`)                                     | Devise                                                                                                                                                                                       |
| `notes`                                                                                      | `text not null default ''` (≤ 500 car.)                                          | Notes & conditions                                                                                                                                                                           |
| `issued_at`                                                                                  | `timestamptz not null default now()`                                             | Date d’émission                                                                                                                                                                              |
| `expires_at`                                                                                 | `timestamptz not null`                                                           | Échéance (`issued_at + validDays`, 1 à 60 jours)                                                                                                                                             |
| `accepted_at`                                                                                | `timestamptz`                                                                    | Horodatage d’acceptation client                                                                                                                                                              |
| `revoked_at`                                                                                 | `timestamptz`                                                                    | Horodatage de retrait par la pro                                                                                                                                                             |
| `created_by`                                                                                 | `uuid`                                                                           | Auteur (`auth.uid()`)                                                                                                                                                                        |
| `request_id`                                                                                 | `uuid not null`, `unique (business_id, request_id)`                              | Idempotence à la création                                                                                                                                                                    |

### `private.group_quote_accept_log`

- `id bigint generated always as identity primary key`
- `network_key text not null` (via `private.client_hub_network_key(p_client_ip)`)
- `created_at timestamptz not null default now()`
- Sert uniquement à borner les appels publics d’acceptation (20 / heure / réseau, purge automatique > 24 h).

## 2. Droits & surface RPC

- `revoke all on private.group_quotes, private.group_quote_accept_log from public, anon, authenticated;`
- Toutes les RPC sont `SECURITY DEFINER`, `SET search_path = ''`, révoquées de `public`.
- **Surface `anon` : 0 nouvelle fonction** (`tests/integration/schema.test.ts` inchangé).
- **RPC côté pro (`GRANT EXECUTE TO authenticated` uniquement)**, gardées par `private.assert_group_quotes_access(p_business_id)` (membre actif `owner` ou `admin`) :
  - `public.create_group_quote(p_business_id, p_request_id, p_token_hash, p_draft)` — plafond 500 devis / établissement (`quota_exceeded`), verrou transactionnel sur `(business_id, request_id)` pour l’idempotence, vérification de chaque `serviceId` dans `public.services`, recalcul serveur des totaux.
  - `public.list_group_quotes(p_business_id)` — renvoie les 50 derniers devis triés par `issued_at desc`.
  - `public.revoke_group_quote(p_business_id, p_quote_id)` — verrou `FOR UPDATE`, retrait d’un devis `sent`.
- **RPC publiques (`GRANT EXECUTE TO service_role` uniquement)**, appelées exclusivement côté serveur Next.js (`src/app/(public)/devis/[token]/page.tsx` et `POST /api/public/quotes/[token]/accept` avec contrôle `same-origin`) :
  - `public.get_public_group_quote(p_token_hash)` — lecture lecture-seule par `token_hash`.
  - `public.accept_group_quote(p_token_hash, p_client_ip)` — limite de débit 20/h par réseau (`rate_limited`), verrou `FOR UPDATE`, transition atomique `sent` → `accepted`.

## 3. Durée de vie du jeton

- **Format :** jeton aléatoire CSPRNG de 32 octets (`64` caractères hexadécimaux minuscules dans `/devis/[token]`). Aucune donnée personnelle (nom, lieu, prix) dans l’URL ni dans les journaux HTTP. Aucune clé secrète partagée (`signing.ts` supprimé).
- **Validité :** choisie par la pro entre **1 et 60 jours** (défaut **14 jours**), traduite en `expires_at` côté PostgreSQL.
- **Expiration :** dès que `status = 'sent' AND expires_at <= now()`, le statut effectif renvoyé est `expired` et `accept_group_quote` refuse avec `quote_expired`. Le lien reste lisible en mode expiré (sans bouton d’acceptation) afin que le client sache contacter l’établissement.
- **Rétention / purge (question ouverte pour Cloud) :** faut-il purger ou anonymiser automatiquement les devis `expired` / `revoked` après un délai (ex. 12 mois) ?

## 4. Retrait du devis & machine à états

- `sent` → `revoked` via `revoke_group_quote` (action pro **Retirer**) :
  - Atomique sous `FOR UPDATE`, renseigne `revoked_at = now()`.
  - Idempotent si déjà `revoked`.
  - Refusé avec `invalid_status_transition` si le devis est déjà `accepted` (un devis accepté reste traçable pour les deux parties).
  - Côté client (`/devis/[token]`), un devis `revoked` affiche un bandeau d’avertissement sans bouton d’acceptation, et `accept_group_quote` rejette avec `invalid_status_transition`.
- `sent` → `accepted` via `accept_group_quote` (bouton client **Accepter ce devis**) :
  - Idempotent si déjà `accepted` (double-clic sans erreur).
  - Uniquement après acceptation confirmée, un lien secondaire propose de consulter les créneaux sur `/b/[slug]` (aucune promesse de réservation automatique).

## 5. Écarts hors lot

- Pas d’encaissement en ligne des arrhes/acompte dans ce lot (couvert par Stripe Connect `#196`).
- Pas de blocage automatique de créneau agenda ni d’e-mail automatique de notification à la pro dans ce lot.
