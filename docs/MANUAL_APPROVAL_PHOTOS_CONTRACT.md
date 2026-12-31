# Contrat : demandes à valider (`booking-requests`)

Le ou la pro choisit, prestation par prestation, de valider chaque demande avant qu'elle devienne un rendez-vous. Éteint par défaut. Migrations : `20261216100000`, `20261226100000`, `20270117100000`.

## La règle

- Une demande **garde sa place 24 h au plus**, jamais au-delà de l'heure demandée. Sans réponse, la place se libère à la seconde ; la demande passe à `expired` et l'e-mail part au passage suivant de `/api/cron/emails` (5 min).
- La demande passe par le chemin de la réservation (`private.connect_book`) jusqu'à son refus `approval_required` : horaires, délai, options, prix attendu, zone de déplacement, pause, téléphone obligatoire, tout est vérifié pareil. Aucune offre (`quoteRef`) n'y est appliquée, aucun acompte n'est demandé.
- Accepter : même heure, durée ajustable (5 à 720 min), prix égal ou plus bas. Plus cher ou une autre heure : `booking_request_terms_changed`, car la personne ne l'a pas accepté. À domicile, les frais de déplacement restent ceux annoncés à la demande (`travel.feeCents`, en plus du prix), même si le réglage change entre-temps.
- La liste d'attente ne propose jamais une prestation à valider (`waitlist_unavailable`).
- Éteindre le réglage n'annule pas les demandes déjà en attente.

## Le réglage (pro)

`getCatalogAction()` : chaque service porte `approval: { required, photos, photoPrompt }`.
`setServiceApprovalAction({ serviceId, requiresApproval, photos, photoPrompt })` rend le service à jour.
`setAllServicesApprovalAction({ requiresApproval })` : toutes les prestations d’un coup, actives ou non ; les réglages de photos restent. Rend le catalogue entier. Une prestation créée ensuite démarre sans validation.

## La page publique

Catalogue public : `requiresApproval` ; `photoPrompt` vaut `null` sans photos, `""` avec photos sans consigne, sinon la consigne.

`POST /api/public/booking-requests` : le corps de `POST /api/bookings` (`slug`, `serviceId`, `startsAt`, `firstName`, `lastName`, `email`, `phone`, `requestId`, `optionChoiceIds`, `expectedPriceCents`, `expectedDurationMinutes`, `travel`) plus `projectBrief` (2000 caractères).

- JSON, ou `multipart/form-data` avec ce JSON dans `request` et 0 à 4 fichiers `photos` (JPEG, PNG, WebP, 2 Mo chacun).
- Réponse : la demande avec `status` et `expiresAt`. Même `requestId` : même réponse, rien de plus.
- Erreurs à montrer : celles de la réservation, et `rate_limited` (2 demandes en attente par personne chez un même pro, 3 par jour et par réseau chez ce pro).

## La boîte de demandes (pro)

`/app/requests`, `listBookingRequestsAction()` : `status` (`pending`, `approved`, `declined`, `expired`), `expiresAt`, `options`, `travel` (seulement tant qu'elle attend), `projectBrief`, `photos` (adresses signées, 15 min).
`approveBookingRequestAction({ bookingRequestId, durationMinutes?, priceCents?, proResponseNote? })`, `declineBookingRequestAction({ bookingRequestId, reason? })`. Le motif est envoyé à la personne ; la note reste au pro.
Erreurs : `booking_request_expired`, `booking_request_already_decided`, `booking_request_terms_changed`, et ailleurs dans l'agenda `booking_request_held` (la place est gardée pour une demande).

## Les e-mails

Pour le ou la pro : une demande attend. Pour la personne : reçue, refusée, restée sans réponse ; acceptée, c'est la confirmation habituelle. Envoyés après la réponse, repris par `/api/cron/emails`, 24 h au plus.

## Données

L'adresse d'un déplacement est effacée de la demande dès qu'elle est close. L'effacement et l'export d'une fiche couvrent les demandes. Photos : espace privé, contenu vérifié, 90 jours.
