# UI Paiements Clients — Stripe Connect, Empreinte CB, Acomptes & Arrhes (`src/features/client-payments-ui/`)

> **PR `#199` BLOQUÉE EN BROUILLON :** dès qu’une règle d’acompte ou d’empreinte est enregistrée sur une prestation, la base refuse les réservations en ligne sans paiement (`payment_required`). **Ne pas fusionner `#199` avant le branchement du paiement côté cliente** sur la page publique de réservation.

**Branche :** `gemini/client-payments-ui` (basée sur `origin/integration/backend-1611`)  
**Zéro migration SQL · Zéro fichier de `src/features/public-booking` modifié.**

## 1. Écran pro (`/app/settings/payments`, couvert par `#199`)

Aligné champ pour champ sur le contrat backend de Codex (`PR #196`, `src/features/client-payments/contracts.ts`) :

- `POST /api/client-payments/connect` : lance l’onboarding Stripe Connect de la propriétaire (`0 %` commission Higani) ou signale que le compte est déjà prêt (`{ ready: true }`).
- `client_payment_rule` : lecture et écriture de `none` | `card_hold` (`label: "fee"`, `delayDays: 0..30`, `automatic`, `cents | percent`) | `deposit` (`label: "acompte" | "arrhes"`, `cents | percent`).
- Garde-fous de l’écran pro :
  - si la lecture de la règle actuelle échoue ou renvoie un format illisible, l’écran affiche une erreur explicite et **bloque l’enregistrement** (aucun risque d’écraser une règle existante par « aucun paiement ») ;
  - les erreurs de lecture des prestations remontent en bandeau d’erreur ; la devise réelle de `business_settings.currency` est utilisée ;
  - un pourcentage donnant un montant `< 0,50 €` (minimum Stripe) déclenche un avertissement immédiat et bloque l’enregistrement ;
  - le texte d’aperçu passe par une fonction pure partagée `describePaymentRuleForClient(priceCents, rule, currency)` (prête à être réutilisée côté cliente ; aucune promesse de « mention exacte » tant que le parcours cliente n’est pas branché).

## 2. Plan court pour le paiement côté cliente (proposition pour Cloud & Claude UI — non codé)

Aucun fichier de `src/features/public-booking` n’est modifié ici ; Babso décidera qui implémente ce lot.

1. **Lecture de la règle à la sélection de la prestation :** appeler `GET /api/client-payments/policy?slug=<slug>&serviceId=<id>` dès qu’une prestation est choisie. Si la réponse indique une règle active (`mode !== "none"`), afficher la mention produite par la **même fonction partagée** `describePaymentRuleForClient(priceCents, rule, currency)` et mémoriser `revision` + `amountCents`.
2. **Bouton de confirmation et consentement explicite :** sur l’étape récapitulatif, afficher une case/validation explicite du montant (`accepted: true`, `acceptedCents`) adaptée au mode (`Empreinte 0 € aujourd’hui` vs `Payer l’acompte / les arrhes`).
3. **Création du checkout Stripe :** au clic sur confirmer, appeler `POST /api/client-payments/checkout` avec `{ booking, revision, acceptedCents, accepted: true }` (et `idempotencyKey` déjà porté par `booking`).
4. **Paiement / empreinte Stripe Elements :** monter Stripe PaymentElement avec `{ clientSecret, stripeAccount: account }` retourné par `/checkout` (`SetupIntent` pour `card_hold` ou `PaymentIntent` pour `deposit`) jusqu’à `expiresAt`, puis confirmer/rediriger vers l’écran de confirmation en interrogeant `GET /api/client-payments/status`.
5. **Cas limites à couvrir :** `policy_changed` / révision périmée (recharger la règle avant retry), expiration du hold (`expiresAt`), refus 3D Secure / carte refusée (message clair sans perte des coordonnées saisies), et repli propre si la règle vaut `none` (flux existant `/api/bookings` inchangé).
