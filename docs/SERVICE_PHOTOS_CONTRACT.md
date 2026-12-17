# Contrat — Photos par prestation (Point 38)

## Périmètre & Choix d'architecture

- **Migration :** `supabase/migrations/20261219200000_service_photos.sql` (dans la plage réservée Gemini `20261215`–`20261219`, zéro collision avec Claude `<= 20261214` et Codex `>= 20261220`).
- **Zéro impact sur `public.services` :** table dédiée `public.service_photos` (`0..2`, max 3 photos par prestation, position `0` = photo principale). Aucun test `tests/upgrade/*.test.ts` impacté.
- **Sécurité & quotas :**
  - Bucket Storage privé `service-photos` (`public = false`, max `3 Mo`, `JPEG / PNG / WebP`), zéro policy publique sur Storage.
  - Validation **magic bytes** côté serveur avant tout upload, avec **rollback Storage automatique** si la base refuse.
  - Quotas atomiques sous `pg_advisory_xact_lock` : **3 photos / prestation** et **100 photos / établissement**.
  - Visibilité publique alignée sur `private.business_id_by_slug(p_slug)` : un établissement non publié ou une prestation inactive ne servent rien.

## Endpoints & Raccordement Claude UI

- **Lecture publique (mini-site & `/b/[slug]`) :**
  - RPC `get_public_service_photos(slug)` → liste `{ id, service_id, alt_text, position }`.
  - Image proxy : `GET /api/public/service-photos/[slug]/[photoId]` (`Content-Type` vérifié, `X-Content-Type-Options: nosniff`, `Cache-Control: public, max-age=3600`).
- **Gestion pro (`/app/services/photos` ou intégration directe dans le catalogue) :**
  - `POST /api/pro/service-photos` (`multipart/form-data` : `serviceId`, `file`, `altText?`).
  - `DELETE /api/pro/service-photos/[photoId]` (supprime DB + objet Storage).
  - `PATCH /api/pro/service-photos/reorder` (`{ serviceId, photoIds }`, met la photo choisie en position `0`).
  - Composant multi-univers prêt à l'emploi : `ServicePhotoManager` (tokens sémantiques Higani uniquement).
