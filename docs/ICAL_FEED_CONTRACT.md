# Contrat — Flux Calendrier Privé Apple & Outlook (`src/features/ical-feed/`)

**Branche :** `gemini/apple-outlook-ical-feed` (basée sur `origin/integration/backend-1611`)  
**Migration SQL :** `supabase/migrations/20261219100000_calendar_ical_feed.sql` (dernière case de la plage réservée Gemini `20261215*`–`20261219*`).  
**100 % additif · Zéro fichier existant modifié · 0 € d'API tierce.**

## Sécurité & Confidentialité

- **Jeton 256 bits haché SHA-256 uniquement en base :** le jeton brut n'est affiché qu'au moment de sa création/régénération et n'est jamais conservé en clair dans PostgreSQL (`token_hash` unique 64 hex).
- **Révocation instantanée :** régénérer ou désactiver le lien invalide immédiatement l'ancien jeton.
- **Minimisation des données :** le flux `text/calendar` (RFC 5545) expose uniquement les rendez-vous confirmés (`J−30` à `J+180`, prestation + prénom/nom d'affichage + horaires UTC). Les `internal_notes` et e-mails/téléphones clients ne quittent jamais la base dans le flux iCal.
- **Compatibilité :** fonctionne nativement dans Apple Calendrier (iPhone/iPad/Mac via `webcal://`), Outlook Web/Desktop et Google Agenda sans OAuth payant.
