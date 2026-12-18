# Temps de pose et carnets

La migration 20261222100000 est autonome sur 2aea4f7a. Elle remplace la contrainte de capacité des rendez-vous pendant une seule transaction verrouillée. Prévoir une fenêtre adaptée au volume du remplissage initial et de la construction GiST. Les lignes historiques restent continues.

## Disponibilité

`serviceProcessing(client, businessId, serviceId, input?)` lit le réglage sans input ou le modifie pour un propriétaire ou administrateur. Les trois propriétés applicationMin, processingMin, finishMin sont des nombres entiers strictement positifs dont la somme égale la durée du service. Envoyer {enabled: false} pour revenir à une durée continue. Changer la durée du catalogue désactive la règle des futures réservations.

La visite cliente conserve toute sa durée. Les deux intervalles de travail figés dans private.appointment_work sont les seules occupations de capacité, avec les minutes des options et le battement en fin de visite. Le déplacement à durée et service identiques conserve la découpe. Pour une pose de 10 h 15 à 11 h 15, une coupe de 30 min suivie de 15 min de battement peut commencer à 10 h 30. À 10 h 45 elle empiéterait sur la finition. Une réservation à intercaler doit entrer en entier dans la pause. La règle ne suppose aucune disponibilité supplémentaire pour d’autres intervenants. Les indisponibilités externes, dont les calendriers synchronisés, restent bloquantes. La grille de prévisualisation peut utiliser processingSchedule. Seule la base arbitre le créneau.

## Carnet nominatif

Les fonctions de src/features/packages s’utilisent avec la session pro, propriétaire ou administrateur.

- issuePackage attribue un carnet de 1 à 1 000 séances à un client et une prestation de cet établissement. Transmettre clientId, serviceId, title, sessions et requestId. Il s’agit d’un droit de réservation. La vente, le paiement et la comptabilité restent distincts.
- listPackages renvoie les carnets et leurs soldes par client. Un visiteur ne peut pas utiliser un carnet avec une simple adresse e-mail.
- bookSession prend packageId, startsAt ISO avec zone et requestId UUID. Le serveur fixe client et prestation, verrouille le planning puis le carnet, débite et crée la réservation dans la même transaction. Toute erreur annule le débit. Réutiliser la même clé uniquement pour rejouer la même intention. Le résultat est exhausted ou booked avec appointmentId, replayed et le solde courant.
- Annuler avant le début et au plus tard au préavis figé recrédite une fois. En l’absence de préavis chiffré, une annulation par le pro avant le début est acceptée. Une absence ou une annulation tardive consomme la séance. Un transfert de client ou de service impose de régulariser la séance d’origine.

Les tests d’intégration couvrent concurrence, idempotence, séparation des établissements, historique, changement de règle, refus du créneau et délais. Régénérer les types à la consolidation. Les écrans pro et la vente de carnets en ligne restent hors de ce contrat.
