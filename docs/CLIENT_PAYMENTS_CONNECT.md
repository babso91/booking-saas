# Paiements des rendez-vous par compte connecté

Branche autonome sur 2aea4f7a. La migration 20261221100000_client_payments_stripe_connect.sql ne modifie aucun droit ni contrat de facturation SaaS. Pas de clé partagée avec #179. Aucune carte ne transite par le serveur Higani. Désactivé sans configuration. Les tests injectent un transport local.

## Raccordement pro

1. POST de même origine sur `/api/client-payments/connect` depuis une session propriétaire. Le serveur crée une fois le compte Express, interroge Stripe et lie le compte à l'établissement de la session. Si `ready=false`, rediriger le propriétaire vers `url`, lien à usage unique. Sur /app?connect=return ou refresh, rappeler le POST pour vérifier les capacités ou redemander un lien. La redirection seule ne vaut jamais activation.
2. RPC authentifiée `client_payment_rule(p_business_id, p_service_id, p_rule?)`. Sans règle en argument, lecture. Le propriétaire écrit une règle validée selon `src/features/client-payments/contracts.ts`. Unité cents ou percent (entier 1–100). Pour une avance, choisir mode deposit et label acompte ou arrhes. Pour la carte enregistrée, choisir mode card_hold, label fee, automatic et delayDays entre 0 et 30. Le délai en jours de 24 h sert de préavis pour l’annulation tardive et d’attente après le début du rendez-vous en cas d’absence. Le mode none désactive l’obligation pour les nouvelles réservations.
3. Débit manuel éligible via `client_request_fee(p_business_id,p_appointment_id)` par le propriétaire. Le cron traite également le mode automatique. Sont retenus une absence effectivement marquée, une annulation tardive par la personne dans le Hub, et une annulation tardive dite au ou à la pro (voir « Carte enregistrée, annulation par téléphone »). Ni un simple retard ni une annulation par le ou la pro ne déclenchent un débit. Si le Hub refuse l’annulation hors délai, aucun événement n’est émis. Aucune déduction depuis un texte libre.

## Raccordement client

- Lire `GET /api/client-payments/policy?slug=…&serviceId=…`. En mode none, conserver /api/bookings. Sinon afficher avant consentement le prix final, le montant de l’avance ou des frais, le délai, la politique, le débit manuel ou automatique et le caractère futur du débit. Un SetupIntent n’autorise ni ne bloque une somme. Une carte enregistrée peut être refusée lors du débit ultérieur.
- POST `/api/client-payments/checkout` avec booking (mêmes coordonnées et choix que /api/bookings, requestId UUID aléatoire stable), revision de la règle, accepted=true après consentement explicite et acceptedCents. Le montant indiqué sert uniquement à détecter une divergence. Le serveur effectue le calcul en EUR, arrondi au centime, de 50 centimes au prix total. Les options, réductions, horaires et limites du parcours normal sont revérifiés dans PostgreSQL. Un appel de réservation directe sans paiement échoue avec payment_required.
- Retour data de type CheckoutDto. Initialiser Stripe.js avec stripeAccount égal à account, et utiliser clientSecret pour confirmSetup ou confirmPayment. Ne jamais journaliser le secret. Relire via `POST /api/client-payments/status` avec checkoutId et requestId dans le corps JSON. Ces deux routes ne mettent rien en cache. Les deux RPC sous-jacentes sont réservées au serveur. Seul confirmed donne un rendez-vous. La consultation n’accorde aucun droit sur la fiche. Les options marketing et parrainage de la route standard ne sont pas exécutées par ce webhook.
- Le créneau et son battement sont réservés au plus 10 minutes, sans dépasser la durée du devis ni le début prévu. La disponibilité revient à l’expiration même sans cron. Après abandon ou modification incompatible, un paiement tardif ne crée aucun rendez-vous. Il rejoint la file refund_due. Après confirmation, voir « Qui annule, qui garde quoi ».

## Tout payer en ligne, payer le reste, une règle pour toutes les prestations

Migration 20270104100000_full_online_payment.sql.

- **Tout le prix à la réservation.** Règle `{ mode: "deposit", label: "total", unit: "percent", value: 100, keepLate }`. Même parcours que l’acompte, montant égal au prix final (options et réductions comprises, frais de déplacement exclus comme pour l’acompte).
- **Le reste en ligne.** `balanceOnline: true` sur une règle acompte ou arrhes. La clé n’apparaît que lorsqu’elle est choisie. Seules les conditions acceptées à la réservation comptent : changer la règle ensuite ne touche pas les rendez-vous déjà pris.
  - `GET /api/client-hub/businesses/:businessId/appointments/:appointmentId/balance` répond `BalanceDto` : `totalCents` (toujours présent, frais de déplacement compris), `dueCents` (null si rien n’est à payer en ligne maintenant), `paidCents`, `refunding`.
  - `POST` même adresse, corps `{ acceptedCents }`, même origine. Réponse `BalanceCheckoutDto` : utiliser `clientSecret` avec `stripeAccount: account`. Un autre montant que celui dû est refusé (`stale_payment`) : relire puis réafficher.
  - Après paiement, relire le GET. Seul l’événement signé de Stripe change `paidCents`.
  - Payable à partir du début du rendez-vous, jamais avant.
  - Si la somme a été notée sur place, ou le rendez-vous annulé, pendant le paiement, l’argent repart (`refunding`), par le même cron que les autres remboursements.
  - « Ton argent » : ligne en ligne de libellé `balance`, déduite de ce qui reste à confirmer.
- **Une règle partout.** `savePaymentRuleForAllAction({ rule })` l’applique à toutes les prestations actives, tout ou rien. Réponse `{ applied, skipped }` : `skipped` liste les prestations dont le prix ne peut pas la porter, laissées telles quelles.
- Enregistrer deux fois la même règle garde sa révision : un paiement en cours n’est pas refusé.

## Qui annule, qui garde quoi

Migration 20270105100000_refund_on_cancellation.sql. Décidé par Babso le 24/12.

|                                    | Acompte, arrhes                        | Tout le prix                           |
| ---------------------------------- | -------------------------------------- | -------------------------------------- |
| Le ou la pro annule                | tout est rendu                         | tout est rendu                         |
| Annulation à temps par la personne | `keepOnTime` % gardés (100 par défaut) | tout est rendu                         |
| Trop tard, ou absence              | tout est gardé                         | `keepLate` % gardés, choix obligatoire |

- **« À temps »** : le délai d’annulation déjà réglé (`cancellation_lead_minutes`), figé avec le rendez-vous, 24 h si aucun n’est réglé. Un seul délai partout. Si la personne déplace elle-même son rendez-vous, le délai reste compté sur la date d’origine (la plus proche des deux si elle l’avance) ; déplacé ensuite par le ou la pro, il repart de cette date. Pareil pour les frais d’une carte enregistrée. À dire avant de payer et avant de déplacer. `GET /api/client-payments/policy` le donne dans `cancelLeadMinutes`, avec `keepOnTime` et `keepLate`. Changer ce délai change la révision des règles : les conditions sont relues avant de payer.
- **Qui annule.** Depuis l’espace client, c’est la personne. Depuis l’agenda, c’est le ou la pro, sauf `cancelAppointmentAction({ …, requestedByClient: true })` (un appel, un message). À demander seulement si de l’argent en ligne est détenu.
- **Avant de choisir** : `getOnlineMoneyAction({ appointmentId })` liste ce qui a été payé en ligne, avec `refundIfCustomerCancels` et `refundIfAbsent`. Sans `appointmentId` (propriétaire seul) : remboursements en cours (`refunding`) ou bloqués (`review`, à régler à la main).
- **Côté client** : `BalanceDto.ifCancelled` (`refundCents`, `keptCents`) avant d’annuler, puis `refunding` et `refundedCents`. Avec une carte gardée, `feeIfCancelled` donne les frais dus si la personne annule maintenant (0 si elle est à temps, null sans carte).
- **Absence** : l’argent part 24 h après, pour laisser corriger une erreur. Redevenu présent avant, rien ne part. Les frais automatiques d’une carte enregistrée attendent aussi 24 h ; demandés à la main, ils partent tout de suite.
- **Payé sans rendez-vous** (créneau pris ou règle changée entre-temps) : la ligne apparaît dans la liste du ou de la propriétaire avec `appointmentId: null`, et `contact` (e-mail, sinon téléphone) pour joindre la personne. Ces coordonnées sont effacées dès que la somme est rendue ; l’adresse reste un jour de plus dans la file d’e-mails, le temps de prévenir la personne. `contact` et le nom peuvent manquer si l’annonce de Stripe arrive plus d’une heure après la fin du délai de paiement.
- Le reste payé en ligne est toujours rendu si le rendez-vous n’a pas lieu.
- « Ton argent » garde l’encaissement à sa date et ajoute une ligne `returned` le jour du remboursement.
- Arrhes, annulation par le ou la pro : Higani rend la somme payée. Le double prévu par la loi reste à régler directement.
- **Solde Stripe trop bas** : Stripe garde le remboursement en attente, l’envoie seul dès que le solde suffit, et abandonne après 45 jours. Pendant ce temps, l’état reste `refunding` avec `waiting: true`. Ne jamais proposer de rendre la somme à la main à ce moment : la personne serait remboursée deux fois. Cas courant : les frais Stripe du paiement ne sont pas rendus, donc le solde d’un compte tout neuf ne couvre pas un remboursement complet.
- `review` : Stripe a refusé ou abandonné, la somme reste à rendre. L’événement signé de Stripe corrige l’état tout seul, y compris pour un remboursement du même montant fait à la main dans Stripe, ou de la totalité, même avant l’annulation, et même si Stripe le garde en attente : Higani n’en refait pas un second. S’il échoue ensuite, la somme redevient détenue quand le rendez-vous tient toujours, sinon elle passe à rendre soi-même. Un remboursement **partiel** d’un autre montant n’est pas déduit : ne jamais en faire. La facture d’un rendez-vous ne déduit que la part de l’acompte réellement gardée. Un remboursement réussi qui échoue ensuite (carte clôturée) revient en `review`.

- **Rendu autrement** : `markRefundGivenAction({ id, method })`, `method` valant `cash` ou `transfer`, propriétaire seul, uniquement pour une ligne en `review`. La ligne disparaît, « Ton argent » ajoute un `returned` avec ce moyen, et un nouvel échec annoncé par Stripe ne la fait pas revenir. `stale_payment` : Stripe a rendu la somme entre-temps, ou c’est déjà noté ; relire. Pas de retour en arrière : demander confirmation, et rappeler de vérifier dans Stripe que la somme n’est pas déjà partie.
- Côté client, `BalanceDto.refundedByHandCents` est la part de `refundedCents` qui n’est pas revenue sur la carte.

### Abandon, relance, e-mail

Migrations 20270108100000 et 20270109100000.

- **Paiement abandonné** : `POST /api/client-payments/release` avec `{ checkoutId, requestId }` répond `{ released }`. Stripe annule d’abord le paiement, puis le créneau se libère. `released: false` : la carte est passée ou en cours, relire `status`. À appeler seulement sur un abandon clair (autre créneau, renoncement), jamais quand la page se recharge. Ensuite, un nouveau `requestId`.
- **Relancer un remboursement** : `retryRefundAction({ id })`, propriétaire seul, ligne en `review`. La ligne repasse en `refunding` et part au passage suivant du cron, cinq minutes au moins après l’essai précédent. Higani lit d’abord chez Stripe ce qui a déjà été rendu : un remboursement déjà fait est reconnu, pas refait. `stale_payment` : relire.
- **E-mail de remboursement** : envoyé quand Stripe confirme, par la file habituelle. Rien si la somme a été rendue en espèces ou par virement. Si un remboursement confirmé échoue plus tard, aucun second e-mail ne le dit.

### Carte enregistrée, annulation par téléphone

- `getOnlineMoneyAction({ appointmentId })` ajoute une ligne `label: "fee"`, `state: "card"` tant que le rendez-vous est confirmé : `amount` (frais acceptés, rien n’est pris), `feeIfCustomerCancels` (0 si la personne est encore à temps), `feeIfAbsent`.
- À temps ou trop tard : le délai de la règle (`delayDays`), pas celui des remboursements.
- `cancelAppointmentAction({ …, requestedByClient: true })` rend les frais possibles à demander dans « Ton argent » (`chargeFeeAction`) pendant 30 jours. Ils ne partent jamais seuls après une annulation dite par téléphone, même avec `automatic: true`.
- Le ou la pro annule : jamais de frais. Un rendez-vous déjà annulé par le ou la pro ne peut plus être attribué à la personne (`stale_appointment`).
- Prix, prestation ou fiche changés depuis la réservation : les frais ne sont plus dus, les deux montants valent 0.

Limites connues : pas de reçu séparé pour le reste. Absence dont une part a déjà été rendue, puis rendez-vous annulé par le ou la pro : le reste n’est pas rendu tout seul, l’écran doit dire ce qui est encore gardé (`amount` moins `refundCents`). Des frais déjà partis chez Stripe au moment où l’absence est corrigée restent prélevés : les rendre se fait dans Stripe. Un remboursement sans rendez-vous réussi puis rejeté par la banque revient en `review` sans nom ni contact, déjà effacés. Une somme notée comme rendue en espèces, puis remboursée aussi depuis Stripe, n’est pas signalée.

## Exploitation et vérifications avant activation

Configurer côté serveur STRIPE_CONNECT_SECRET_KEY et STRIPE_CONNECT_WEBHOOK_SECRET dédiés. Déclarer le webhook **comptes connectés** /api/webhooks/stripe-connect pour payment_intent.succeeded, setup_intent.succeeded, refund.created, refund.updated et refund.failed. Sans les trois derniers, un remboursement en attente ne se termine jamais à l’écran. Contrôler le compte, l’environnement, le corps brut signé, le délai de cinq minutes, l’identifiant d’intention, la réservation, le montant, la devise et la commission. Les paiements directs incluent application_fee_amount=0. Les frais du prestataire de paiement subsistent.

Planifier /api/cron/client-payments avec CRON_SECRET, toutes les quelques minutes : tous les remboursements en dépendent, cinq par passage. À la mise en ligne de `20270105100000`, le suspendre depuis la migration jusqu’au nouveau code : l’ancien prend un remboursement en attente chez Stripe pour un échec. Il efface les coordonnées des tentatives expirées depuis une heure et traite les frais et remboursements. Les clés d’idempotence sont stables par opération. Un refus de débit ou de remboursement, une réponse illisible ou un délai dépassé passe l’opération en `review` sans nouvel envoi automatique. Le traitement continue avec la suivante. En l’absence de référence, rapprocher le compte connecté et la métadonnée `client_payment` avant toute intervention. Une interruption du processus ou un échec d’enregistrement en base laisse une reprise sous bail de 5 minutes, bornée à 23 h. Le compteur `processed` inclut les opérations envoyées en vérification. Les cas review nécessitent un rapprochement manuel auprès de Stripe, y compris les authentifications supplémentaires. Les confirmations passent par les files e-mail et calendrier habituelles.

Restent à vérifier avant activation commerciale le parcours hébergé en sandbox Stripe, l’acceptation effective des paramètres par le compte, les retours 3-D Secure, les conditions d’encaissement et les écrans de consentement. Les essais locaux n’utilisent ni argent ni fournisseur.

[Stripe Connect](https://docs.stripe.com/connect/direct-charges) · [Enregistrement de carte](https://docs.stripe.com/payments/setup-intents) · [Idempotence](https://docs.stripe.com/api/idempotent_requests)

Pour les reçus, la confirmation conserve livemode depuis la signature du webhook. Une valeur nulle indique une origine non établie. Ne jamais comptabiliser un test ni déduire le mode du préfixe du paiement.
