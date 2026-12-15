# Higani · Moteur Liquid Glass WebGL2 & Sweep

## Licence & Attribution

- **Bibliothèque intégrée :** [Liquid Glass UI](https://liquidglass.onemorethink.dev/docs) — **Licence MIT** (usage commercial libre, auteur : Bilal Abdullah Gürşen, `https://github.com/bilalgursen/liquid-glass`).
- **Emplacement :** `src/components/liquid-glass/` (copié verbatim depuis le registre officiel `https://liquidglass.onemorethink.dev/r/liquid-glass.json`).
- **Dépendances ajoutées :** `@ui-sdk/core@0.1.0-beta.13` et `@ui-sdk/react@0.1.0-beta.13` (primitives accessibles sans styles, licence MIT).

## Pourquoi ce moteur change radicalement le mode Glass

- **Vraie réfraction WebGL2 partagée :** un seul moteur GPU (`engine.ts`) capture le fond derrière chaque surface de verre, applique une courbure optique radiale sur les bords (`bendMode: 'radial'`), un givrage maîtrisé (`blur`), une saturation lumineuse (`1.5×`) et **se met en pause totale dès que rien ne bouge** (zéro surcharge CPU/batterie au repos).
- **Physique tactile complète :**
  - `GlassCard` : les bords courbent le décor qui défile derrière.
  - `GlassTabs` : la sélection glisse comme une vraie lentille grossissante.
  - `GlassActionButton` : bouton async dont la gouttelette fusionne dans le corps et peut lancer un **`SWEEP` (`sweepPage`)** (vague lumineuse WebGL2 + View Transitions API).
  - `GlassSlideToConfirm` : piste glisser-pour-confirmer à ressort pour les actions sensibles (acompte, validation).
  - `Switch` (`controls/Switch.tsx`) : interrupteur iOS 26 à lentille de verre dépoli.
- **Repli propre garanti :** sans WebGL2 ou avec `prefers-reduced-motion: reduce`, chaque composant bascule automatiquement sur un rendu CSS propre et lisible (jamais de boîte vide).

## Pont multi-univers Higani

`src/features/appearance/liquid-glass/presets.ts` relie `paletteFor(...)` aux **4 univers dashboard** (`Classique`, `Studio`, `Écrin`, `Carnet`) × `Clair / Sombre` :

- palette de scène ambiante derrière le verre (pour rendre la réfraction visible sans nuire à la lisibilité du texte) ;
- 4 couleurs de vague `SWEEP` calibrées sur l'accent de chaque univers ;
- paramètres `GlassOptics` adaptés au contraste Clair/Sombre.

## Prévisualisation interactive

Route dédiée sans authentification : **`/apercu/liquid-glass`** (accessible en desktop et mobile `390×844`, sans modifier les 4 shells existants de Claude UI avant décision de raccordement).
