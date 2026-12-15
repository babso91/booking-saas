# Higani · Vrai Liquid Glass cristal WebGL2 dans les 4 dashboards

## Licence & Attribution

- **Bibliothèque intégrée :** [Liquid Glass UI](https://liquidglass.onemorethink.dev/docs) — **Licence MIT** (usage commercial libre, auteur : Bilal Abdullah Gürşen, `https://github.com/bilalgursen/liquid-glass`).
- **Emplacement :** `src/components/liquid-glass/` (curaté : uniquement les briques utiles à Higani).
- **Dépendances ajoutées :** `@ui-sdk/core@0.1.0-beta.13` et `@ui-sdk/react@0.1.0-beta.13` (primitives accessibles sans styles, licence MIT).

## Ce qui a été branché dans les 4 vrais dashboards (`Classique`, `Studio`, `Écrin`, `Carnet`)

Monté automatiquement dans `AppearanceProvider` uniquement quand le mode **`glass`** est actif (`DashboardLiquidGlass` dans `src/features/appearance/optics/dashboard-liquid-glass.tsx`), sans toucher aux 4 fichiers shell de Claude UI :

- **Verre cristal transparent (`blur: 0`, `bendMode: "edge"`, dispersion prismatique, Fresnel, caustique, miroir) :**
  - **Docks flottants & rails** (`.glass-dock`, `.glass-studio-dock`, `.liquid-rail`) : verre cristal transparent (`tint` 0.14–0.16) qui réfracte en direct ce qui défile en dessous. Sur `.glass-studio-dock[data-glass-ready]`, les liens basculent en `var(--ink)` pour rester parfaitement lisibles sur fond clair comme sombre.
  - **Pastille d'onglet active (`Tabs` / `.pro-room-indicator`)** : goutte loupe cristal (`magnify: 0.14`, `tint: 0.08`, `dispersion: 0.38`) façon `GlassLens`.
  - **Boutons, icônes, selects, dropdown triggers, accordéons (`<summary>`), groupes de boutons** : goutte transparente façon bouton Play (`tint: 0.08–0.10`, `swell: true`, `pull: true`). Les boutons pleins (`bg-signature`, `bg-ink`) passent en `material="tinted"` pour garder un contraste WCAG impeccable.
  - **Grandes cartes** (`.liquid-card`, `.ecrin-object`, `.glass-surface`) & **bannière signature** (`.glass-signature`) : verre cristal léger (`tint: 0.16–0.20`) ou teinté (`material="tinted"` pour `.glass-signature`), **immobiles** (`swell: false`, `pull: false`) et sans imbrication carte-dans-carte.
  - **Overlays flottants** (`[data-sheet]`, `[data-agenda-menu]`, `[role="menu"]`, `[role="dialog"]`, `[role="status"]` toasts) : verre cristal surélevé (`tint: 0.24–0.28`).
- **Transition de thème Venom préservée :** `src/features/appearance/optics/reveal-theme.ts` conserve l'effet organique `ink-mask` d'origine (pas de vague `Sweep`).
- **Repli propre garanti :** sans WebGL2, avec `motion="none"`, `prefers-reduced-motion: reduce` ou `prefers-reduced-transparency: reduce`, tout revient automatiquement au rendu CSS d'origine.

## Ce qui a été volontairement exclu (hors-périmètre Higani)

- **Pas** de page vitrine séparée (`/apercu/liquid-glass` supprimée).
- **Pas** de `RangeSlider`, `SlideToConfirm`, `GlassSearch`, `GlassDateReel`, `GlassCounter`, ni `Sweep` (`glass-sweep.ts`) — fichiers supprimés du dépôt.
- **Pas** de canvas WebGL2 sur les `<input>` / `<textarea>` du dashboard, les `[role="switch"]`, les lignes de liste pleine largeur ni les liens texte nus (`GlassInput` reste disponible dans `src/components/liquid-glass/` pour la landing ou le signalement).
