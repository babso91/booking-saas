# UI Paiements Clients — Stripe Connect, Empreinte CB, Acomptes & Arrhes (`src/features/client-payments-ui/`)

**Branche :** `gemini/client-payments-ui` (basée sur `origin/integration/backend-1611`)  
**Zéro migration SQL · Zéro fichier existant touché.**

Aligné champ pour champ sur le contrat backend de Codex (`PR #196`, `src/features/client-payments/contracts.ts`) :

- `POST /api/client-payments/connect` : lance l'onboarding Stripe Connect du propriétaire (`0 %` commission Higani).
- `paymentRuleSchema` : `none` | `card_hold` (`label: "fee"`, `delayDays: 0..30`, `automatic`, `cents | percent`) | `deposit` (`label: "acompte" | "arrhes"`, `cents | percent`).
- Prévisualisation transparente de la phrase juridique exacte présentée au client lors de sa réservation.
