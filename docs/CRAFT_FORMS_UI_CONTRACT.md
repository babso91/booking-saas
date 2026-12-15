# Fiches métier pré-RDV & décharge signée au doigt (`/app/forms`)

## Raccordement natif au backend existant (0 migration SQL)

Branche directement l'interface pro sur le contrat servi `docs/CLIENT_FORMS_CONTRACT.md` (`src/features/client-forms/actions/forms.ts`) :

- `listFormTemplatesAction()`
- `createFormTemplateAction({ requestId, draft })`
- `saveFormDraftAction({ templateId, expectedDraftVersion, requestId, draft })`
- `publishFormTemplateAction({ templateId, expectedDraftVersion, requestId })`

## Ce qui est ajouté

1. **5 modèles métier prêts en 1 clic** (`src/features/client-forms/craft-presets.ts`) :
   - Tatouage — Décharge & consentement pré-séance
   - Coiffure — Fiche technique coloration & historique
   - Massage / Bien-être — Bilan de confort & contre-indications
   - Toilettage mobile — Fiche animal & tempérament
   - Detailing auto / Terrain — Check-in véhicule & accès
2. **Signature manuscrite tactile horodatée** (`src/features/client-forms/components/signature-pad.tsx`) : zone `<canvas>` fluide doigt/souris/stylet (`touch-action: none`) avec empreinte SHA-256 et horodatage pour validation sur place ou en aperçu.
3. **Écran pro multi-univers `/app/forms`** (`src/features/client-forms/components/forms-studio.tsx`) : création 1 clic depuis un modèle métier, édition des questions (texte, choix unique, oui/non, attestation), publication vers le Hub client, et aperçu interactif avec signature.
