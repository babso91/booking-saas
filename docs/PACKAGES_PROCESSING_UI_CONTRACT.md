# UI Carnets de Séances & Temps de Pose (`src/features/packages-ui/`)

**Branche :** `gemini/packages-processing-ui` (basée sur `origin/integration/backend-1611`)  
**Zéro migration SQL · Zéro fichier existant touché.**

Aligné champ pour champ sur le contrat backend de Codex (`PR #197`, `src/features/packages/index.ts` & `src/features/availability/processing.ts`) :

- **Carnets de séances (`package_issue` / `package_list` / `package_book`) :** émission d'un carnet `N` séances (ex. 5 ou 10 séances coaching/massage/beauté) relié à un client et une prestation, suivi de la jauge `restantes / total` et pose de séance.
- **Temps de pose (`service_processing` / `processingSchedule`) :** découpe `Application → Pose libre (créneau intercalable) → Finition` avec frise visuelle temps réel vérifiant `applicationMin + processingMin + finishMin <= durationMinutes`.
