# Contrat — Mode « Domicile / Terrain » & Actions Pro 1-Tap (`travel-zones`)

**Statut :** implémenté sur la branche isolée `gemini/field-travel-mode`  
**Migration SQL :** `supabase/migrations/20261215100000_field_travel_mode.sql` (plage réservée `20261215*`–`20261219*`, zéro collision avec le Lot 4 `<= 20261204*` et Codex `>= 20261220*`).

---

## 1. Objectif produit

Permettre aux prestataires de terrain et aux indépendants mixtes studio/domicile (plombier, detailing auto, coach sportif, toiletteur itinérant, maquilleuse événementielle…) d'utiliser Higani sans coût d'API tierce (0 €) et sans impacter les pros 100 % studio :

1. **Rétrocompatibilité totale :** le mode déplacement est **désactivé par défaut** (`enabled = false`) pour tout business existant. Aucun champ supplémentaire n'est demandé au client tant que le pro ne l'active pas.
2. **Autocomplétion d'adresse 0 € :** proxy serveur vers l'API officielle française **Base Adresse Nationale** (`https://api-adresse.data.gouv.fr/search/`), sans clé Google Maps payante.
3. **Tournées géographiques par jour de la semaine :** un pro peut associer des secteurs (codes postaux exacts `35700` ou préfixes `35`, `750`) à chaque jour de semaine (`0 = dimanche … 6 = samedi`).
   - Si un jour n'a **aucune** zone configurée, tous les codes postaux sont acceptés ce jour-là.
   - Si un jour a **au moins une** zone configurée, seuls les codes postaux correspondants sont autorisés ; l'interface indique au client les jours de tournée correspondant à son code postal.
4. **Temps de trajet tampon & fenêtre d'arrivée :**
   - `travel_buffer_minutes` (`0..180 min`) permet d'absorber le trajet entre deux interventions.
   - `arrival_window_minutes` (`0 | 15 | 30 | 45 | 60 min`) affiche au client une fenêtre d'arrivée réaliste (ex. *« Passage prévu entre 14h00 et 14h30 »*).
   - `travel_fee_cents` (`0..100000`) permet d'afficher des frais de déplacement fixes transparents.
5. **Actions Pro 1-Tap à 0 € :** depuis la fiche rendez-vous dans l'agenda, le pro dispose en 1 tap de :
   - **« Je suis en route (~X min) »** (WhatsApp `wa.me` ou SMS natif `sms:` pré-rempli, 0 € de crédit SMS),
   - **« Rappel RDV »** (WhatsApp ou SMS natif pré-rempli, 0 €),
   - **« Itinéraire GPS »** (Google Maps universel vers l'adresse d'intervention).

---

## 2. Invariants sécurité & base de données

- **Deny by default & RLS :** `business_travel_settings` et `business_travel_zones` ont `ENABLE ROW LEVEL SECURITY` avec contrôle strict via `public.is_business_member(business_id)`. `anon` n'a aucun accès direct aux tables.
- **Lecture publique contrôlée :** `public.get_public_travel_config(p_slug text)` (`SECURITY DEFINER`, `search_path = ''`) ne renvoie que la configuration publique non sensible (réglages d'affichage + zones par jour).
- **Écriture atomique pro :** `public.replace_business_travel_settings(...)` prend le verrou `pg_advisory_xact_lock` sur `business_schedule:<business_id>` avant de remplacer les réglages et les zones dans une même transaction.
- **Validation serveur à la réservation :** `public.attach_appointment_travel_details(...)` (`service_role` uniquement, appelée depuis `POST /api/bookings`) vérifie côté PostgreSQL que le code postal du client correspond aux zones autorisées pour le jour civil du rendez-vous (dans le fuseau IANA du business) et fige les snapshots (`service_address`, `arrival_window_minutes_snapshot`, `travel_fee_cents_snapshot`).
- **Zéro rupture avec `create_public_booking` :** la signature de `public.create_public_booking` n'est pas modifiée afin de garantir une fusion sans conflit avec les chantiers parallèles (Lot 4 / Stripe Connect / Brevo SMS).
