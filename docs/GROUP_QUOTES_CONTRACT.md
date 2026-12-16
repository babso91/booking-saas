# Contrat technique — Devis groupes & multi-prestations (`#210`)

## Périmètre

Permet à une professionnelle (mariage, événementiel, duo animaux, grosse pièce tatouage, detailing SUV, intervention terrain) de préparer un devis multi-lignes à partir de son catalogue de prestations, de le persister côté serveur, de le partager via un lien à jeton opaque (`/devis/[token]`), de suivre son statut (`Envoyé`, `Accepté`, `Retiré`, `Expiré`), et de le retirer tant qu’il n’est pas accepté.

## Sécurité & données personnelles

- **Zéro donnée personnelle dans l’URL ni dans les journaux** : le lien `/devis/[token]` porte uniquement un jeton aléatoire opaque de 32 octets (64 caractères hexadécimaux). Seul son condensat SHA-256 (`token_hash`) est stocké dans `private.group_quotes`.
- **Aucune clé partagée ni repli dangereux** : le fichier `signing.ts` est supprimé (aucun recours à `CLIENT_HUB_SESSION_SECRET` ni à `SUPABASE_SERVICE_ROLE_KEY` pour signer).
- **Schéma privé & zéro exposition `anon`** :
  - `private.group_quotes` et `private.group_quote_accept_log` sont révoquées de `public`, `anon`, `authenticated`.
  - Les RPC côté pro (`create_group_quote`, `list_group_quotes`, `revoke_group_quote`) sont `SECURITY DEFINER`, `SET search_path = ''`, accordées uniquement à `authenticated` et protégées par `private.assert_group_quotes_access(p_business_id)` (membre `owner` ou `admin`).
  - Les RPC publiques (`get_public_group_quote`, `accept_group_quote`) sont accordées uniquement à `service_role` et appelées exclusivement côté serveur Next.js (`src/app/(public)/devis/[token]/page.tsx` et `POST /api/public/quotes/[token]/accept`). Aucune nouvelle fonction n’est ajoutée au rôle `anon`.
- **Anti-abus** :
  - Plafond de 500 devis par établissement côté serveur (`quota_exceeded`).
  - Limitation de débit sur l’acceptation publique : 20 appels/heure par réseau (`private.client_hub_network_key`), au-delà → `rate_limited`.
  - Vérification `same-origin` sur `POST /api/public/quotes/[token]/accept` (rejet si `Origin` présent et différent de l’hôte).

## Calcul serveur & catalogue

- Chaque ligne du devis peut référencer une prestation réelle du catalogue (`serviceId`, validé dans `public.services` pour `business_id = p_business_id`, sinon `service_not_found`).
- Les montants (`subtotal_cents`, `discount_cents`, `total_cents`, `deposit_cents`) et `total_duration_minutes` sont recalculés côté PostgreSQL.
- `create_group_quote` est idempotent sur `(business_id, request_id)` via verrou transactionnel (`pg_advisory_xact_lock`).

## Machine à états

- `sent` → `accepted` via `accept_group_quote` (atomique `FOR UPDATE`, idempotent si déjà `accepted`, refusé avec `quote_expired` après `expires_at` et `invalid_status_transition` si `revoked`).
- `sent` → `revoked` via `revoke_group_quote` (idempotent si déjà `revoked`, refusé avec `invalid_status_transition` si `accepted`).
- `expired` est calculé dynamiquement dès que `status = 'sent' AND expires_at <= now()`.

## Écarts connus (hors lot)

- Le devis accepté n’encaisse pas automatiquement les arrhes/acompte en ligne (le paiement en ligne Stripe Connect vit dans la PR Codex `#196`) et ne bloque pas automatiquement un créneau dans l’agenda : l’écran public distingue explicitement la validation du devis (« Accepter ce devis ») puis propose ensuite un lien secondaire vers la page de prise de rendez-vous (`/b/[slug]`).
- L’envoi d’e-mail automatique à la pro lors de l’acceptation est hors périmètre de cette PR.
