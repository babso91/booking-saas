# Contrat — Mode « Sur demande / Validation manuelle » & Upload Photos Client (`booking-requests`)

**Statut :** implémenté en local sur la branche isolée `gemini/manual-approval-photos`  
**Migration SQL :** `supabase/migrations/20261216100000_manual_approval_and_photos.sql` (plage réservée `20261215*`–`20261219*`, zéro collision avec le Lot 4 `<= 20261204*` et Codex `>= 20261220*`).

---

## 1. Objectif produit

Permettre aux prestations sur-mesure ou techniques (tatouage, plomberie/chauffage, coloration/balayage complexe, maquillage mariage, detailing sur véhicule particulier) de passer par une **demande préalable avec photos** avant de verrouiller un créneau à l'agenda :

1. **Rétrocompatibilité totale :**
   - Par défaut sur chaque prestation : `requires_approval = false`, `allow_photo_upload = false`.
   - Aucun changement sur la contrainte `appointments.status`, la contrainte d'exclusion GiST `appointments_no_overlap`, ni la signature de `public.create_public_booking`.
2. **Demande client avec brief & 0 à 4 photos :**
   - Le client choisit une prestation et un créneau souhaité, décrit son projet (`project_brief`) et peut joindre jusqu'à **4 photos** (`JPEG`, `PNG` ou `WebP`, max **2 Mo** chacune).
   - Aucun créneau n'est bloqué tant que le pro n'a pas validé.
3. **Validation pro avec ajustement durée & prix en 1 clic :**
   - Dans `/app/requests`, le pro voit les photos (via URL signées temporaires 15 min), lit le brief, peut **ajuster la durée** (ex. `120 → 180 min`), le **prix** (ex. `250 € → 400 €`) ou l'horaire, puis clique **« Valider et placer à l'agenda »**.
   - Une seule transaction PostgreSQL (`public.approve_booking_request`, sous verrou `business_schedule:<id>`) crée/retrouve le client dans `public.clients`, insère le vrai rendez-vous confirmé dans `public.appointments` (protégé par `appointments_no_overlap`), et lie `booking_requests.appointment_id`.
   - En cas de refus (`public.decline_booking_request`), la demande passe à `declined` avec motif optionnel et rien n'est écrit dans l'agenda.

---

## 2. Sécurité & maîtrise des coûts Storage

- **Validation binaire stricte (magic bytes) :** le serveur inspecte les premiers octets (`FF D8 FF` JPEG, `89 50 4E 47` PNG, `RIFF....WEBP` WebP) avant d'écrire dans Supabase Storage — aucun SVG, HTML ou fichier renommé n'est accepté.
- **Bucket privé (`booking-request-photos`) :** jamais public ; accès uniquement via URLs signées courtes générées côté serveur après contrôle d'appartenance au business (`public.is_business_member`).
- **Rollback propre :** si la RPC SQL `create_booking_request` échoue après upload Storage, les objets uploadés sont supprimés immédiatement.
- **Purge 90 jours :** chaque photo porte un `expires_at` (`now() + interval '90 days'`) pour éviter toute dérive de coût Supabase Storage.
