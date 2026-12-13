# Contrat — Cartes Cadeaux & Relance Avis Google J+1 (`src/features/growth-tools/`)

**Branche :** `gemini/gift-cards-google-reviews` (basée sur `origin/integration/backend-1611`)  
**Migration SQL :** `supabase/migrations/20261218100000_gift_cards_and_google_reviews.sql` (plage réservée `20261215*`–`20261219*`).  
**100 % additif · Zéro fichier existant modifié.**

## 1. Cartes cadeaux / Bons cadeaux

- Émission côté pro avec code lisible unique par établissement (`HIG-XXXX-XXXX`, alphabet sans `0/O/1/I/L`), validité configurable (`3 à 36 mois`, défaut `12 mois`), montant en centimes (`5 €` à `2 000 €`).
- **Décompte atomique SQL (`public.redeem_gift_card`) :** verrou `FOR UPDATE` sur la carte, refuse si expirée / annulée / solde insuffisant, écrit une ligne immuable dans `gift_card_redemptions` (idempotent par `request_id`), passe automatiquement la carte à `depleted` lorsque `remaining_amount_cents = 0`.
- Annulation traçable (`public.void_gift_card`).

## 2. Relance Avis Google J+1 (acquisition locale gratuite sans marketplace)

- Table `public.business_review_settings` (RLS `public.is_business_member`) : lien direct d'avis Google Business Profile (`https://...`), délai (`2..168 h`, défaut `24 h`), message personnalisé.
- Permet d'envoyer une demande d'avis Google à 0 € (1-tap WhatsApp / SMS / copier) et prépare le branchement automatique sur les rendez-vous passés à `completed`.
