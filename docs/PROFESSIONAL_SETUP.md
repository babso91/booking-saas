# Configuration de l'activité : prestations et horaires (PR #20)

Une professionnelle nouvellement inscrite configure seule ses prestations et ses horaires. Ces réglages sont enregistrés dans Supabase et utilisés par le moteur existant (agenda, disponibilités). Les garanties d'écriture (création idempotente, versions, semaine attendue) viennent du backend : voir [`SETUP_WRITE_GUARANTEES_HANDOFF.md`](SETUP_WRITE_GUARANTEES_HANDOFF.md).

## Écrans

| Route                 | Composant             | Contenu                                                                                                         |
| --------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------- |
| `/app/services`       | `ServicesManager`     | Liste, création, modification, activation et désactivation, ordre, suppression d'une prestation jamais réservée |
| `/app/settings/hours` | `BusinessHoursEditor` | Horaires hebdomadaires : jours ouverts ou fermés, plusieurs plages par jour                                     |
| `/app/welcome`        | `OnboardingSuccess`   | « Mise en route » : prestations, puis horaires, puis rendez-vous                                                |
| `/app`                | `SetupChecklist`      | Bandeau compact au-dessus de l'agenda, tant que les prestations ou les horaires manquent                        |

**Navigation :**

- sur ordinateur, la barre latérale affiche « Prestations » et « Horaires » ;
- sur téléphone, « Prestations » prend la place de « Fidélité » (qui était « Bientôt ») dans la barre d'onglets, et « Horaires » se trouve dans la feuille « Compte ».

Ces pages restent accessibles à tout moment, pas seulement après l'inscription.

## Contrats utilisés

- **Prestations :** `listServicesAction`, `createServiceAction` (avec `requestId`), `updateServiceAction` (seuls les champs modifiés, avec `expectedVersion`), `setServiceActiveAction` (par valeur, sans version), `reorderServicesAction` (la liste complète, comme l'exige `reorder_services`), `deleteServiceAction` (`in_use` si la prestation a été réservée : l'écran propose alors de la désactiver).
- **Horaires :** `listBusinessHoursAction` et `replaceBusinessHoursAction`, qui remplace la semaine entière de façon atomique (`replace_business_hours`), seulement si elle est encore la semaine `expected`. L'écran envoie toujours la semaine complète, reconstruite depuis la lecture ; un jour fermé n'a aucune plage.
- **Jours de réservation (point 218) :** les jours ouverts à la réservation en ligne sont ceux de la semaine qui ont au moins une plage. Un jour sans plage n'offre aucun créneau public, et la route de réservation refuse un envoi forgé pour ce jour, même à une heure habituelle. Une date peut ouvrir exceptionnellement un jour fermé (horaires par date), et seulement aux plages de cette date. Un changement de semaine s'applique aussitôt. Fermer un jour n'arrête que la réservation en ligne : la pro peut toujours y placer une cliente depuis son agenda. Preuve : `tests/integration/booking-days.test.ts`.
- **Horaires par date :** une date peut avoir plusieurs plages (12 au plus, sans chevauchement, garanti par la contrainte `business_date_hours_no_overlap`). Elle **remplace** les horaires habituels de son jour, comme avant : les dates déjà enregistrées gardent leur sens. L'éditeur (`DateHoursEditor`) part des plages habituelles de ce jour (`readDateHoursAction` renvoie `ranges`, null si la date suit la semaine, et `usual`). Ajouter 10:00–12:00 garde donc 18:00–20:00, et une plage habituelle peut être retirée pour cette date seulement. `saveDateHoursAction` appelle `set_business_date_ranges`, qui remplace toutes les plages de la date d'un coup, seulement si elles sont encore celles lues (`expected`), sous le verrou des horaires ; sinon `stale_business_hours`. Un renvoi de la même modification est accepté. Null rétablit la semaine. Fermer toute une journée reste le rôle des fermetures. L'ancien appel à une plage, `set_business_date_hours`, reste accepté pendant un déploiement et ne fusionne jamais plusieurs plages.
- **Préavis minimum :** choisi à l'inscription, modifiable ensuite dans Horaires (`BookingNoticeEditor`, `setBookingNoticeAction`, propriétaire ou admin de l'établissement seulement). Choix : aucun, ceux de l'inscription, ou la valeur actuelle si elle est autre. Les créneaux publics suivent la règle du serveur aussitôt ; les rendez-vous déjà pris ne changent pas.
- **Rythme des réservations (points 220 et 221) :** dans « Horaires », la propriétaire ou une admin choisit l'intervalle des créneaux proposés (toutes les 5, 10, 15, 20, 30, 45 min, 1 h, 1 h 30 ou 2 h) et la pause gardée après chaque rendez-vous (aucune à 1 h). Le préavis garde son propre réglage (ci-dessus). `BookingRhythmEditor` enregistre les deux ensemble par `setBookingRhythmAction` (refusé aux praticiennes) dans `business_settings`. Une valeur posée ailleurs (inscription, import) reste affichée telle quelle. Les créneaux partent de chaque heure d'ouverture puis suivent l'intervalle (`private.compute_available_slots`) ; la route de réservation refuse un horaire hors de cette grille (`slot_unavailable`). Les rendez-vous déjà pris gardent leur pause d'origine (`buffer_minutes_snapshot`). Les horaires (semaine et dates) se choisissent à 5 minutes près (point 221) : ouvrir à 9 h 05 donne 9 h 05, 9 h 20… avec un intervalle de 15 min. Pas de migration : tout existait en base.
- **Fermeture imprévue (point 101) :** fermer des dates où des clientes sont réservées n'est plus refusé sans issue. `ClosuresEditor` reçoit `schedule_conflict` et ouvre `ClosurePlanner` sur `closure_preview` : les rendez-vous confirmés de ces dates, avec ce qu'il faut pour prévenir chaque cliente. Pour chacun, la pro choisit **annuler** ou **reporter** (nouvelle date et heure locales, hors des dates fermées, à venir). Elle peut ajouter un mot pour ses clientes (500 caractères), puis confirme une fois. `closure_commit` fait tout ou rien, sous le verrou du planning, une seule fois par `requestId` : les annulations, les reports (par `agenda_set_appointment_status` et `agenda_update_appointment`, avec les mêmes règles et déclencheurs que un par un), la fermeture, puis les e-mails.
  - **Refus :** les décisions doivent couvrir exactement les rendez-vous touchés, aux versions vues (`closure_stale` sinon : la liste est rechargée). Un horaire de report pris, bloqué ou fermé donne `closure_conflict`, qui nomme le rendez-vous. Plus de 100 rendez-vous : `too_many_appointments`.
  - **E-mails :** chaque cliente qui a une adresse est prévenue, même si la pro avait saisi le rendez-vous elle-même, puisqu'elle confirme une fermeture après avoir vu la liste. L'annulation ou le report dit « exceptionnellement fermé à la date prévue », avec son mot (`payload.closure`, lu par l'envoi sous `notice`). Une cliente annulée reçoit le lien pour reprendre rendez-vous. Un rendez-vous déjà commencé ne donne pas lieu à un e-mail. Les clientes sans adresse sont listées, avec leur téléphone.
  - **Fermer aujourd'hui** commence la fermeture maintenant : les rendez-vous terminés restent tels quels. Réservé au propriétaire et aux admins.
- **Devise :** `getBookingSettingsAction`.
- **Fuseau :** celui de l'activité, lu dans la session (`business.timezone`). Les heures sont des heures murales `HH:MM`, comparées en minutes, sans `Date` ni fuseau du navigateur.
- **Progression :** `getSetupProgress` (nouvelle fonction de lecture, `src/features/businesses/data/setup-progress.ts`) compte les prestations actives et les plages horaires, sous RLS.
- **Agenda :** `listAgendaServices` lit les prestations actives dans l'ordre configuré. Les plages d'ouverture de l'agenda viennent de `business_time`, à partir des mêmes `business_hours`. Il n'existe aucun second modèle d'horaires.

## Sûreté des écritures

Ce sont les mêmes règles que pour la PR #19.

- **Pendant un enregistrement :**
  - champs en lecture seule et gestionnaires de saisie ignorés (une frappe tardive ne change pas ce qui est envoyé) ;
  - fenêtre impossible à fermer ;
  - aucun double envoi.
- **Succès :** affiché seulement après confirmation du serveur.
- **Échec :** brouillon exact conservé et déverrouillé, avec un nouvel essai.
- **Brouillons :** conservés pour la session du navigateur, par prestation, avec « Garder pour plus tard » et « Abandonner mes modifications » sur une ligne à part. Quitter la page ne les perd pas. Rouvert sur une prestation modifiée entre-temps, un brouillon est comparé (voir plus bas), jamais envoyé ni supprimé sans choix. Il n'est effacé qu'après un enregistrement confirmé ou un abandon explicite.
- **Brouillons par identité :** chaque brouillon (création, modification, horaires) appartient à l'utilisateur connecté **et** à l'activité, tous deux lus dans la session serveur (`requireReadyBusiness`), jamais fournis par le client. L'écran est recréé pour chaque identité : si la page est rendue à nouveau pour une autre identité sans être démontée (autre compte, autre activité), aucun état, brouillon ou réponse tardive de la précédente n'est affiché, conservé ni envoyé. Les vérifications d'appartenance côté serveur restent la seule autorisation. Tous les brouillons sont effacés à la déconnexion. Seules des valeurs saisies (nom, prix, horaires) et l'identifiant de requête sont stockés, en `sessionStorage`.
- **Création d'une prestation :** un `requestId` par création. Elle est gardée comme « non confirmée » dès l'envoi : une réponse qui n'atteint jamais le formulaire (page quittée, changement d'identité) est signalée au retour et renvoyée avec le même `requestId`.
  - Après une réponse perdue (« Création non confirmée »), renvoyer les mêmes valeurs réutilise le même `requestId` : le backend renvoie la prestation déjà créée, jamais une seconde.
  - La création en cours (saisie, `requestId`, réponse perdue) est gardée pour la session, par activité : fermer le formulaire ou quitter la page ne l'oublie pas. La liste l'indique (« Une création n'a pas été confirmée », « Reprendre la création »).
  - Des valeurs modifiées, ou une nouvelle création volontaire, ont un nouveau `requestId` ; l'écran le dit si une création non confirmée est en cours.
  - `idempotency_conflict` : rien n'est renvoyé automatiquement. Choix explicite : « La créer comme nouvelle prestation » (nouveau `requestId`) ou « Abandonner ».
  - `service_deleted` : jamais recréée implicitement ; la liste est relue et l'écran le dit.
- **Modification d'une prestation :** envoyée avec la version lue (`expectedVersion`). En cas de `stale_service`, la version actuelle est relue et comparée champ par champ, la saisie est conservée et rien n'est envoyé avant un choix :
  - « Garder mes modifications » / « Garder ma saisie » : les champs modifiés par la professionnelle sont gardés, les autres prennent la valeur actuelle, et seuls ses champs sont envoyés, sur la nouvelle version ;
  - « Reprendre la version actuelle ».
  - Un brouillon gardé puis rouvert sur une prestation changée entre-temps est comparé de la même façon.
- **Erreurs sur une ligne :** une suppression refusée (`in_use`) ou une activation refusée est affichée sur la ligne, mais ne verrouille rien ; seule une opération en cours verrouille la liste.
- **Activation :** par valeur, sans version. Le bouton envoie l'état inverse de celui affiché : une vue périmée ne peut produire qu'une écriture sans effet, et la réponse remplace la ligne (version comprise). L'ordre ne change pas la version.
- **Horaires :** envoyés avec la semaine de départ du brouillon (`expected`), sans relecture préalable. En cas de `stale_business_hours`, la semaine actuelle est lue et affichée, le brouillon est conservé et rien n'est remplacé sans un choix : « Remplacer par mes horaires » (envoyé contre la semaine affichée ; refusé et comparé à nouveau si elle change encore), « Reprendre les horaires actuels » ou « Continuer à modifier ».
- **Horaires non enregistrés : jamais perdus en silence.**
  - Un lien interne (barre latérale, barre d'onglets, feuille « Compte »…) ouvre une demande : « Enregistrer et continuer » (la navigation n'a lieu qu'après confirmation de l'enregistrement), « Quitter sans enregistrer » ou « Continuer à modifier ». Seuls les clics simples vers une autre page de l'application sont retenus, et seulement tant qu'il y a des modifications.
  - Fermer ou recharger l'onglet demande une confirmation au navigateur (`beforeunload`).
  - Une autre sortie (bouton Précédent) garde la semaine non enregistrée pour la session, avec la semaine dont elle est partie. Elle est proposée au retour (« Brouillon non enregistré restauré »). Si les horaires enregistrés ont changé depuis, elle est quand même restaurée (« Brouillon restauré, horaires modifiés ») et comparée aux horaires actuels, avec les trois mêmes choix ; « Continuer à modifier » reste fondé sur la semaine de départ, donc l'enregistrement est de nouveau refusé et comparé tant qu'elle est périmée.

## Sa page publique

La réservation en ligne existe (`/b/[slug]`, [`PUBLIC_BOOKING_CONTRACT.md`](PUBLIC_BOOKING_CONTRACT.md)) : sa page de réservation, ou son site une fois publié. Son adresse est donc un vrai lien, jamais « Bientôt » :

- **barre latérale et feuille « Compte » / « Plus »** des quatre styles (`PublicLink`) : l'adresse s'ouvre dans un nouvel onglet, et « Copier le lien » copie l'adresse complète (l'origine où elle se trouve). Si le presse-papiers est refusé, l'adresse est sélectionnée pour une copie à la main ;
- **Studio**, dès qu'une version est en ligne : « Voir mon site en ligne » et « Copier le lien » ;
- **bienvenue** : prestations et horaires ouvrent la réservation en ligne, et chaque rendez-vous arrive dans l'agenda. La troisième ligne de la mise en route est « Ton site », facultative : elle ne compte pas dans « x sur 2 », puisque sans site sa page est sa page de réservation ;
- **agenda vide** : les rendez-vous réservés en ligne y arrivent aussi.

## Limites connues

Les garanties d'écriture sont fournies par le backend (migration `20261016090000_setup_write_guarantees.sql`). Elles sont testées contre PostgreSQL réel dans `tests/integration/professional-setup-concurrency.test.ts`. Contrat et passation UI : [`SETUP_WRITE_GUARANTEES_HANDOFF.md`](SETUP_WRITE_GUARANTEES_HANDOFF.md).

- **Création de prestation idempotente :** un nouvel essai avec le même `requestId` ne crée jamais de seconde prestation.
- **Prestations versionnées :** une modification fondée sur une lecture périmée est refusée (`stale_service`), jamais appliquée sans le dire.
- **Horaires comparés à la semaine lue :** un enregistrement fondé sur une semaine périmée est refusé (`stale_business_hours`), de façon atomique.
- **Interface :** branchée sur ces garanties (voir « Sûreté des écritures »).
- **Pas encore d'écran :** le fuseau de l'activité et les exceptions (fermetures, ouvertures exceptionnelles) ont déjà leurs actions.

## Recette en staging (comptes fictifs uniquement)

1. Se connecter avec un compte professionnel fictif, nouvellement inscrit.
2. `/app/welcome` affiche « Mise en route », 0 étape sur 2. Cliquer sur « Ajouter mes prestations ».
3. Créer trois prestations, par exemple :
   - Pose cil à cil, 120 min, 110 € ;
   - Remplissage, 60 min, 55 € ;
   - Rehaussement, 75 min, 65 €.
4. Dans « Horaires » :
   - ouvrir du lundi au samedi ;
   - mardi : 9:00–12:30 et 13:30–19:00 ;
   - samedi : 10:00–16:00 ;
   - dimanche fermé ;
   - enregistrer : le message « Horaires enregistrés. » s'affiche.
5. Recharger les deux pages : tout est identique, et le bandeau « Mise en route » a disparu de l'agenda.
6. Dans l'agenda, « Nouveau rendez-vous » : les trois prestations sont proposées dans l'ordre. Créer un rendez-vous pour une nouvelle cliente.
7. Le rendez-vous apparaît dans l'agenda, au jour choisi.
8. La cliente apparaît dans « Clientes ».
9. Optionnel : désactiver une prestation. Elle n'est plus proposée dans l'agenda, et ses rendez-vous existants la gardent.

Les étapes 1 à 8 sont aussi automatisées contre PostgreSQL réel dans `tests/integration/professional-setup.test.ts`.
