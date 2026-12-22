# UI Carnets de Séances & Temps de Pose (`src/features/packages-ui/`)

**Branche :** `gemini/packages-processing-ui` (basée sur `origin/integration/backend-1611`)  
**Zéro migration SQL · Zéro fichier existant touché.**

Aligné champ pour champ sur le contrat backend de Codex (`PR #197`, `src/features/packages/index.ts` & `src/features/availability/processing.ts`) :

- **Carnets de séances (`package_issue` / `package_list`) :** émission d’un carnet `N` séances relié à un(e) client(e) et une prestation, avec recherche client serveur (au-delà de 200 fiches) et rechargement automatique des carnets enregistrés (`package_list`) à l’ouverture et à chaque changement de client(e).
- **Temps de pose (`service_processing` / `processingSchedule`) :** lecture réelle du réglage enregistré via `service_processing` (sans `p_phases`) au chargement et à chaque changement de prestation, puis édition `Application → Pose libre (créneau intercalable) → Finition` avec frise visuelle temps réel vérifiant `applicationMin + processingMin + finishMin === durationMinutes`. En cas d’erreur de lecture, l’enregistrement est bloqué pour ne jamais écraser un réglage existant.

## Hors périmètre de cette PR (`#200`)

- **`package_book` n’a pas encore d’écran dédié dans cette PR :** le décompte / la pose d’une séance depuis un carnet dans l’agenda ou le parcours de réservation reste à raccorder dans un lot dédié. Cette PR couvre uniquement l’émission (`package_issue`), la consultation par client(e) (`package_list`) et le réglage du temps de pose (`service_processing`).
