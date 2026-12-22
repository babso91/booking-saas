# Contrat UI — Parcours client `/b/[slug]` & Espace Client `/espace` (multi-univers)

## Objectif

Fournir les 6 briques UI côté **client final** qui manquaient pour raccorder les backends déjà livrés par la Triade, en garantissant une **adaptation native à tous les univers Higani** :

- **4 univers Dashboard** (`Classique`, `Studio`, `Écrin`, `Carnet` + modes Clair, Sombre et Glass)
- **3 univers Mini-site** (`Éditorial`, `Sensoriel`, `Expressif` via `blendsIn()` de `SiteBooking`)

## Règle stricte de thématisation (zéro couleur en dur)

Tous les composants de `src/features/client-journeys/` consomment uniquement les variables sémantiques définies dans `src/app/globals.css` (`bg-paper`, `bg-paper-raised`, `bg-sand`, `text-ink`, `text-ink-soft`, `text-ink-muted`, `border-line`, `border-line-strong`, `bg-accent`, `bg-accent-soft`, `text-accent-strong`, `bg-signature`, `text-on-signature`, `bg-success-soft`, `text-success`, `bg-warning-soft`, `text-warning`, `bg-danger-soft`, `text-danger`, `font-display`, `font-sans`) et les primitives `@/components/ui/*`.

## Table de raccordement avec les PRs backend de la Triade

| Bloc UI (`src/features/client-journeys/components/`) | Endpoint / contrat backend                                                         | PR source     |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------- |
| `TravelAddressBlock`                                 | `GET /api/public/address-search`, `get_public_travel_config`                       | Gemini `#186` |
| `RequestPhotosBlock`                                 | `POST /api/public/booking-requests` (multipart 0–4 photos, <= 2 Mo, JPEG/PNG/WebP) | Gemini `#187` |
| `PaymentGuaranteeBlock`                              | `GET /api/client-payments/policy`, `POST /api/client-payments/status`              | Codex `#196`  |
| `GiftCardRedeemBlock`                                | `redeem_gift_card` (format `HIG-XXXX-XXXX`)                                        | Gemini `#192` |
| `ClientPackagesCard`                                 | `package_list` / solde carnet Espace Client                                        | Codex `#197`  |
| `ClientReceiptsCard`                                 | `GET /api/client-hub/receipts` (PDF privé authentifié, jamais d'URL publique)      | Codex `#198`  |

## Aperçu multi-univers

La route `/apercu/parcours-client` permet de prévisualiser les 6 blocs dans les 4 univers dashboard et les 3 univers mini-site sans dépendre des migrations non encore consolidées.
