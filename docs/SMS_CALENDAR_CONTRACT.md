# Rappels SMS et pièce jointe calendrier

## E-mails Resend

Les e-mails existants utilisent leur transport habituel. Le worker ajoute une pièce jointe `rendez-vous.ics` aux types `booking_confirmation` et `appointment_changed`. Le fichier contient l’événement en UTC, le même UID lors d’une modification, une séquence fondée sur la version du rendez-vous, et deux alarmes de calendrier à J−1 et H−1. Le fichier est joint à l’e-mail existant. Il n’entraîne aucun envoi supplémentaire. Le comportement d’import et des alarmes dépend de l’application Agenda du destinataire.

L’outbox gèle la pièce jointe en base avec le reste du message et conserve la même clé d’idempotence Resend lors d’une reprise. Un message déjà gelé avant l’installation garde exactement son contenu initial.

[RFC 5545](https://www.rfc-editor.org/rfc/rfc5545) · [Pièces jointes Resend](https://resend.com/docs/dashboard/emails/attachments)

## Rappel SMS

La migration `20261220100000_sms_brevo_quotas.sql` dépend des rendez-vous, de leurs coordonnées figées à la réservation, et du calcul de rappel déjà présent depuis la migration e-mail. Elle se pose après le lot 4, sur la base de référence 2aea4f7a.

Le cron `GET|POST /api/cron/sms` porte la même authentification Bearer `CRON_SECRET` que les autres crons. Une exécution toutes les cinq minutes prend en charge les rendez-vous confirmés, la veille à 18 h, dans le fuseau de l’établissement. Le rattrapage est limité à 30 minutes. Le worker déclenche uniquement des rappels J−1. Il n’intervient pas dans la transaction de réservation.

Pour activer l’envoi, configurer `SMS_TRANSPORT=brevo` et `BREVO_API_KEY` côté serveur, puis planifier le cron. Le code fait un POST sur `/v3/transactionalSMS/send`. Brevo maintient cet endpoint et a déprécié `/transactionalSMS/sms`. Le modèle tient dans un segment GSM-7 et utilise uniquement un mobile français en E.164 interne. Le corps Brevo reçoit les chiffres incluant le code pays. L’expéditeur est `HIGANI` sur Core. Signature peut configurer un nom de 1 à 11 caractères ASCII alphanumériques, comprenant une lettre. Le tag `biz_<businessId>` identifie l’établissement auprès de Brevo. Les tables SMS ne contiennent ni le numéro ni le corps du message.

[Endpoint Brevo maintenu](https://developers.brevo.com/docs/transactional-sms-endpoints) · [Dépréciation de l’ancien endpoint](https://developers.brevo.com/changelog/2025/5/1)

## Quotas et facturation du lot 4

`private.platform_subscriptions` détermine directement le droit à chaque sélection, au débit sous verrou partagé, à la lecture et au choix de l’expéditeur. Il faut une souscription de source `billing`, active, dans sa période payée et avant une éventuelle date de résiliation. Un devis, une commande en attente, une formule Studio offerte, une bêta, un essai ou un impayé même en grâce donnent zéro SMS en l’absence de période payée active. Le DTO expose le plan SMS effectif (`trial` en essai, `beta` pour les autres droits inactifs). `business_sms_quotas` est créé au premier usage et contient uniquement les compteurs et préférences. Le rappel e-mail conserve son propre échéancier.

| Offre active  | Inclus par mois | Expéditeur              |
| ------------- | --------------: | ----------------------- |
| Bêta ou essai |               0 | Aucun envoi             |
| Core          |              50 | HIGANI                  |
| Signature     |             150 | HIGANI ou nom configuré |

Le système consomme l’inclus puis les crédits bonus. Le mois est calendaire en UTC. Les bonus sont reportés et restent inutilisables si l’abonnement est inactif. Le changement de plan au sein du mois conserve l’inclus déjà consommé. Le premier débit d’un nouveau mois remet ce compteur à zéro. Le crédit de packs doit passer par un flux de paiement idempotent qui ajoute le bonus dans la même transaction que sa propre preuve d’achat. Ce lot expose le solde de packs et sa consommation. Il ne vend pas de packs.

`sms_next_candidates` crée les entrées dues. `sms_reserve_reminder` contrôle la réservation actuelle puis verrouille la ligne de quota et débite exactement une unité. `sms_finish_reminder` enregistre l’acceptation ou restitue l’unité en cas de refus certain. Si une réponse est perdue, l’entrée passe à `unknown` et reste décomptée, car le fournisseur peut avoir accepté l’envoi. Un worker interrompu laisse la même trace après deux minutes. Le couple `(appointment_id, kind)` garantit au plus une soumission par rendez-vous, y compris si le rendez-vous est déplacé après l’envoi. Un déplacement avant la réservation du crédit est revérifié selon le nouvel horaire. Une modification ultérieure peut arriver pendant que le SMS est en transit.

## API espace professionnel

- `GET /api/pro/sms/usage` retourne `{ data: SmsUsage }`. La session détermine l’établissement. Le DTO expose le plan, son activation, les bornes du mois, le quota inclus, sa consommation, les bonus restants, le nombre réservé/consommé dans le mois, le solde disponible et le nom d’expéditeur.
- `PATCH /api/pro/sms/usage` accepte `{ "sender": "MONSTUDIO" }` ou `{ "sender": null }` pour revenir à HIGANI. Seul le propriétaire de l’établissement en Signature active peut écrire. Le résultat est le même DTO.

Les tables sont fermées aux rôles publics. La lecture par RPC vérifie l’appartenance à l’établissement. Les RPC de réservation et de finition sont exécutables uniquement par le rôle serveur. Un client de l’API ne peut ni s’octroyer des SMS ni déclencher le cron.

## Vérification locale

Les tests unitaires couvrent la pièce jointe RFC 5545, son sérialiseur Resend, le transport Brevo simulé et les décisions du worker. Les tests d’intégration couvrent les numéros français, l’isolement, les refus, la reprise après interruption, les changements de mois, la concurrence sur le dernier crédit et l’absence d’appel pour la bêta, l’essai ou le solde nul.
