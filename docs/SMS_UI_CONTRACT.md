# UI Rappels SMS & Quotas Brevo (`src/features/sms-ui/`)

**Branche :** `gemini/sms-quotas-ui` (basée sur `origin/integration/backend-1611`)  
**Zéro migration SQL · Zéro fichier existant touché.**

Consomme directement les endpoints définis par Codex dans `docs/SMS_CALENDAR_CONTRACT.md` (`codex/brevo-sms-calendar`) :

- `GET /api/pro/sms/usage` → `{ data: SmsUsage }`
- `PATCH /api/pro/sms/usage` (`{ sender: string | null }`) → `{ data: SmsUsage }`

## Règles d'interface

- Affiche la jauge du quota inclus (`0 / 50 / 150`), les crédits bonus reportés et le solde disponible.
- Rappelle explicitement que la confirmation e-mail Resend + pièce jointe calendrier `.ics` (alarmes J−1 et H−1) reste active gratuitement quel que soit le solde SMS.
- Autorise la personnalisation de l'expéditeur (`1..11` caractères ASCII alphanumériques contenant au moins une lettre) uniquement pour une offre `signature` active, avec retour en un clic vers `HIGANI` (`sender: null`).
- Affiche une prévisualisation en direct du SMS J−1 (1 segment GSM-7).
- **Alignement `#223` (`business_settings.sms_reminders_enabled`) :** la page serveur lit `business_settings.sms_reminders_enabled` (repli sûr sur `true` avant pose de `20261226`). Si le canal SMS est coupé dans les réglages Studio, un bandeau d'avertissement et un badge « En pause » s'affichent clairement sans dupliquer l'interrupteur Studio.
