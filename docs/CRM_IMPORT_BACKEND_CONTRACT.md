# Contrat — Backend Import CSV Clients (`crm-import-server`)

**Statut :** implémenté en local sur la branche isolée `gemini/crm-import-backend`  
**Migration SQL :** `supabase/migrations/20261217100000_crm_client_import.sql` (plage réservée `20261215*`–`20261219*`)  
**Compatibilité :** implémente à 100 % le contrat proposé par Claude UI (`docs/CRM_IMPORT_PROPOSAL.md` / `CrmImportActions` sur `origin/ui/m3-import`), dans un dossier séparé `src/features/crm-import-server/` pour zéro conflit de fichiers à la fusion.

---

## 1. Règles métier & invariants (zéro fusion silencieuse)

1. **Aperçu sans écriture CRM (`preview`) :**
   - Parse le CSV côté serveur (BOM UTF-8, `;` ou `,`, guillemets RFC 4180), borne la taille (`2 Mo` max, `2 000` lignes max).
   - Chaque ligne est classée en `create` | `unchanged` | `conflict` | `invalid` avec raison explicite :
     - e-mail canonique déjà présent dans `public.clients` → `unchanged / existing_contact`
     - 2e occurrence du même e-mail dans le fichier → `conflict / duplicate_in_file`
     - **téléphone seul déjà utilisé dans `public.clients` → `conflict / shared_phone` (jamais de fusion silencieuse)**
     - ni e-mail ni téléphone → `invalid / missing_contact`
     - e-mail invalide → `invalid / invalid_email`
   - Enregistre le job + un digest `mapping_version` dans `crm_import_jobs` / `crm_import_rows` sans rien écrire dans `public.clients`.

2. **Confirmation atomique & re-lecture (`commit`) :**
   - Vérifie `mappingVersion` (sinon `import_version_conflict` : rien n'est importé).
   - Idempotent par `(business_id, commit_request_id)` : une relance après réponse perdue renvoie le résultat exact déjà enregistré sans créer de doublon.
   - **Relit `public.clients` à l'instant du commit** : si une fiche avec le même e-mail ou téléphone a été créée entre l'aperçu et la confirmation → `conflict / contact_changed`, jamais de fusion silencieuse.

3. **Protection CSV & Export des lignes non importées :**
   - Un nom commençant par `=` reste du texte brut à l'import.
   - Le rapport CSV téléchargeable des lignes non importées neutralise systématiquement les cellules commençant par `=`, `+`, `-`, `@`, `\t` ou `\r` pour bloquer toute injection de formule Excel/LibreOffice.
