# Remplissage auto des trous : liste d'attente & relances douces (`/app/autofill`)

## Raccordement natif au backend existant (0 migration SQL)

Branche directement les écrans manquants sur les contrats déjà servis :

- **Liste d'attente (`docs/WAITLIST_CONTRACT.md`)** :
  - Côté pro : `setWaitlistEnabledAction` (`src/features/booking-policy/actions.ts`) dans `/app/autofill` ;
  - Côté client : pages publiques `/liste-attente/confirmer` et `/liste-attente/offre/[offerId]` lisant le jeton **uniquement depuis le fragment URL `#t=<jeton>`** (jamais en query string ni referrer) et appelant `POST /api/waitlist/requests/confirm`, `GET /api/waitlist/offers/:id` (`X-Waitlist-Token`) et `POST /api/waitlist/offers/:id/claim`.
- **Relances douces & clients dormants (`docs/GROWTH_CAMPAIGNS_CONTRACT.md`)** :
  - Branché sur `estimateCampaignAction` et `scheduleCampaignAction` (`src/features/growth-server/actions.ts`), avec modèles métier zéro jargon et mention transparente du mode simulé tant que le transport marketing réel n'est pas activé.
