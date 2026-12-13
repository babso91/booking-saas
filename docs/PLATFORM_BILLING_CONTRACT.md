# Offre, changement de formule et facturation : contrat servi (M7-R01 à R03)

Réponse de Cloud aux propositions :

- #60 (`docs/PLATFORM_OFFERS_PROPOSAL.md`) ;
- #76 (`PLAN_CHANGE_PROPOSAL.md`) ;
- #77 (`BILLING_SUMMARY_PROPOSAL.md`).

Migration : `supabase/migrations/20261116120000_platform_billing.sql`.

**Simulé ou réel.** Sans clés Stripe, rien n'est débité et `simulated` vaut
`true` dans le résumé et le devis ; avec les clés (section « Stripe »), il vaut
`false`. **Aucun droit ne bouge sans événement de paiement vérifié**, reçu par
un webhook signé : sans paiement, un changement confirmé reste `requested`.

## Réponses aux questions

1. **Qui porte l'offre ?** L'établissement, avec un abonnement par
   établissement. Le droit effectif reste celui du site (`sites.plan`,
   l'autorité du Studio) : un changement appliqué l'écrit là, et nulle part
   ailleurs. Un établissement sans site est en Core.
2. **TTC.** `displayTaxMode: "ttc"` sur chaque prix.
3. **`listOffers`** : l'action `listOffersAction()`, lisible aussi sans
   connexion (`platform_list_offers`), donc utilisable plus tard par la page
   publique des tarifs.

## Actions (`src/features/platform-billing/actions.ts`)

| Contrat UI            | Action                           | Qui                                       |
| --------------------- | -------------------------------- | ----------------------------------------- |
| `listOffers`          | `listOffersAction()`             | tout le monde                             |
| `summary` / `current` | `getBillingSummaryAction()`      | membres                                   |
| `quote`               | `quotePlanChangeAction(input)`   | owner                                     |
| `confirm`             | `confirmPlanChangeAction(input)` | owner                                     |
| `cancelScheduled`     | `cancelScheduledChangeAction`    | owner                                     |
| `requestCancellation` | `requestCancellationAction`      | owner                                     |
| `undoCancellation`    | `undoCancellationAction`         | owner                                     |
| `invoices`            | `listInvoicesAction()`           | owner                                     |
| `openPortal`          | `openBillingPortalAction()`      | owner ; `billing_unavailable` sans Stripe |

- **Résumé** : `BillingSummaryDto` (proposition de #77), avec en plus
  `cadence` et `pending`, le changement en cours au format `PlanChangeDto`.
  Il sert aussi de `current` pour #76 : `{ plan, cadence, revision, pending }`.
- **Prix provisoires** : le modèle commercial n'est pas arrêté. Chaque offre
  porte `provisional: true`, et rien n'est jamais débité.
- **Composant par professionnelle réservable**, prévu sans être figé :
  - une version de prix peut porter `included_bookable_staff` (le nombre de
    professionnelles incluses) et `extra_staff_amount_minor` (le prix de
    chacune au-delà) ;
  - le montant récurrent vaut alors la base, plus chaque professionnelle
    réservable au-delà des incluses ;
  - un compte administratif non réservable ne compte jamais ;
  - **aucune version n'en a aujourd'hui** (`perBookableStaff: null`).
  - Le décompte passe par une seule fonction,
    `private.platform_bookable_staff_count`, qui vaut 1 tant que le lot Équipe
    n'est pas fusionné. À sa fusion, elle comptera les profils réservables.
- **Prix** : versions immuables (`price_version_id`). Au départ : Core
  2900/mois ou 29000/an, Signature 4900/mois ou 49000/an. Un nouveau prix
  passe par une nouvelle version, et un devis valide garde l'ancienne.
- **L'abonnement de départ** reprend l'état actuel : le plan du site, actif,
  « hérité » (rien n'a été payé).

## Devis et confirmation

- **Devis** : `BillingQuoteDto` de #76. Il est immuable, valable 15 minutes,
  et conservé côté serveur. La confirmation le désigne par `quoteId`, jamais
  par un montant.
- **Règles de prix :**
  - **Rien de payé encore** (état hérité, ou abonnement terminé), **ou
    changement de cadence** : le prix entier de la cible, et une nouvelle
    période qui commence au paiement vérifié.
  - **Même cadence, prix plus élevé** : maintenant, au prorata du reste de la
    période payée, 1 au minimum. Exemple : Core payé à mi-mois, puis
    Signature, donne `dueNowMinor` 1000, puis 4900 par mois.
  - **Même cadence, prix inférieur ou égal (une baisse)** : en fin de période,
    rien à payer maintenant. Elle ne s'applique qu'à un renouvellement payé au
    **nouveau** prix.
  - **Une hausse ne se programme jamais en fin de période.**
- **Refus du devis :** `billing_state_changed` si la révision est périmée (une
  révision nulle compte comme périmée), si un changement est déjà en cours,
  ou si la période est échue ou impayée (il faut renouveler d'abord).
- **Confirmation :**
  - Un changement immédiat devient `requested` : aucun droit avant le
    paiement vérifié. Sans paiement, il échoit au bout d'une heure ;
    l'horloge le passe à `failed` une heure plus tard (un paiement fait à
    temps peut encore arriver) ; l'annuler le libère tout de suite.
  - Un changement en fin de période devient `scheduled`.
  - Les deux s'annulent par `cancelScheduledChangeAction`.
  - Un seul changement non résolu par établissement. Rejeu par `operationId`
    (même contenu et même auteur).

## Événements de paiement : `POST /api/billing/events`

- **Authentification** : HMAC du corps brut,
  `X-Billing-Signature: sha256=<hex>` avec `BILLING_WEBHOOK_SECRET` (32
  caractères au moins). Sans secret, tout est refusé (503).
- **Enregistrement** : un seul effet par `eventId`, avant l'acquittement. Une
  redistribution donne un doublon neutre.
- **Version** : `sourceVersion` ordonne les événements d'un même objet, et un
  événement plus ancien est ignoré. Un événement qui ne désigne rien de connu
  est mis de côté pour rapprochement (`staged`), jamais appliqué.
- **Les quatre types d'événements :**
  - `payment_succeeded` (`commandId`, `amountMinor`, `currency` facultatif,
    EUR par défaut). Le paiement d'un changement ouvert s'applique (les droits
    bougent) et émet une facture, seulement si trois conditions tiennent :
    - le montant est celui du devis ;
    - la devise est la sienne ;
    - pour un prorata, la période est toujours celle du calcul.

    Sinon, ou si le changement n'est plus ouvert (annulé, expiré, échoué),
    l'événement est **mis de côté pour rapprochement (`staged`), jamais
    appliqué**.

  - `payment_failed` : le changement échoue, les droits restent les mêmes.
  - `renewal_succeeded` (`businessId`, `amountMinor`) : nouvelle période d'un
    abonnement payant, à son prix, ou au nouveau prix de la baisse programmée
    pour cette échéance (qui s'applique alors). Tout autre montant est refusé
    (`rejected`). Un abonnement qui ne paie rien (hérité, terminé) donne
    `staged`.
  - `renewal_failed` : l'abonnement passe en `past_due`, les droits restent
    jusqu'à la fin de la grâce (7 jours par défaut, 30 au plus). Aucune
    mention publique de l'impayé.

## Résiliation et horloge (`GET|POST /api/cron/platform`, toutes les heures)

- **Résiliation** : à la fin de la période. Elle reste annulable jusque-là,
  et l'abonnement reste actif d'ici là.
- **À l'échéance** : une résiliation arrivée à son terme, ou une grâce
  expirée, termine l'abonnement (`ended`). La formule revient à Core, et les
  données sont gardées. Repartir se fait comme un premier paiement.
- **Commandes en attente** : une commande `requested` restée sans paiement
  expire.
- **Factures** : rattachées à l'établissement et à la période, avec un
  montant et une devise figés. `simulated` vaut `false` pour une facture
  issue d'un paiement Stripe, `true` sinon (migration
  `20261213100000_platform_invoices_paid.sql`). Il dit d'où vient le
  paiement, pas s'il s'agit d'argent réel : avec des clés de test, les
  paiements Stripe sont des paiements de test. Le mode (test ou live) est
  celui des clés du serveur. Ce n'est pas une pièce comptable : la
  comptabilité s'appuie sur Stripe.

## Refus

`quote_expired`, `billing_state_changed` (révision périmée, changement déjà
en cours), `billing_unavailable`, `promo_unavailable` (aucun code
promotionnel pour l'instant), `permission_denied` (une admin), `forbidden`,
`idempotency_conflict`.

## Écarts et hors lot

1. **Pas de code promo**, pas d'essai sans carte, pas de quotas par
   capacité : `getCapabilities` reste la lentille du Studio.
2. **Pas de taxes calculées**, et `requires_action` n'est jamais produit
   (Stripe demande lui-même l'authentification de la carte).
3. **Atelier (M7-R04)** : lot à part.

## Stripe

Migrations : `supabase/migrations/20261204100000_stripe_payments.sql`, puis
`20261214100000_stripe_subscriptions.sql` (abonnements Stripe). Actif
seulement si `STRIPE_SECRET_KEY` et `STRIPE_WEBHOOK_SECRET` sont définies ;
sinon tout reste simulé comme ci-dessus.

- **Le moteur reste l'autorité** : devis, prorata, application des droits.
  Son offre est un **abonnement Stripe** : Stripe encaisse, renouvelle,
  relance et émet une facture numérotée avec son PDF à chaque paiement. Ses
  événements signés deviennent les événements ci-dessus
  (`platform_ingest_event`). Aucun droit sans eux.
- **Payer un changement** : après `confirmPlanChangeAction` qui répond
  `requested`, l'UI appelle `startPaymentAction({ commandId })`, qui répond
  `{ url }`, la page de paiement Stripe (carte, en français). Un premier
  paiement (ou un changement de cadence) y démarre son abonnement Stripe à
  ce prix, avec la période de Stripe ; un abonnement précédent est alors
  annulé. Une montée au prorata se paie une fois, avec sa facture, et son
  abonnement passe au nouveau prix pour le renouvellement suivant. Elle se ferme une
  minute avant l'expiration du changement : un paiement n'arrive jamais pour
  un changement expiré. Si le changement expire dans moins de 31 minutes :
  `billing_state_changed` (refaire un devis). Un second clic rouvre la même
  page. Retour sur `/app/abonnement?paiement=ok` ou `/app/abonnement?paiement=annule`. Les droits
  bougent à la réception de l'événement, pas au retour.
- **Sa carte** est gardée par Stripe (jamais chez nous) et devient celle de
  ses renouvellements. `openBillingPortalAction()` ouvre la page Stripe pour
  la changer (propriétaire seulement, après un premier paiement ; sinon
  `billing_unavailable`), retour sur `/app/abonnement`.
  `getPaymentCardAction()` répond `{ brand, last4 }` pour le reçu, lu chez
  Stripe, ou `null` (sans Stripe, sans paiement ou sans carte). Non nul =
  elle a déjà payé une fois.
- **« Bienvenue dans Higani »** : au premier `payment_succeeded` appliqué, le
  webhook l'envoie une seule fois par établissement à la propriétaire (le même
  pour toutes les offres, `welcome-email.ts`). `welcomed_at` l'enregistre :
  il est réservé avant l'envoi (un seul expéditeur à la fois, même pour deux livraisons simultanées) ; un échec temporaire, ou une réservation laissée par un processus arrêté (expirée après 15 minutes), est repris par l'horloge horaire avec la même clé d'idempotence. Sans transport mail configuré, rien n'est envoyé.
- **Montant minimum** : Stripe refuse un paiement en euros sous 0,50 €. Une montée de formule au prorata coûte donc 50 centimes au moins (`dueNowMinor` ≥ 50), affichés dans le devis avant confirmation. Une demande ouverte sous ce minimum (devisée avant le plancher) n'est jamais payable : `startPaymentAction` répond `billing_state_changed` ; elle l'annule, ce qui la libère tout de suite, puis refait un devis. Sinon, elle échoit une heure après la demande mais ne libère le devis qu'une heure plus tard, au passage de l'horloge (`platform_run_due`).
- **Heure du paiement** : un paiement (d'un changement ou d'un renouvellement) compte s'il est fait (heure de son événement) avant son échéance (l'expiration du changement, la fin de la grâce) et reçu dans l'heure qui suit ; l'horloge ne ferme qu'après cette heure. Le résultat ne dépend donc pas de l'ordre d'arrivée. Au-delà : mis de côté pour rapprochement.
- **Renouvellements** : Stripe débite lui-même son abonnement à l'échéance
  (nouvelle tentative automatique, authentification de la carte demandée
  par e-mail si sa banque l'exige). Sa facture payée (`invoice.paid`) donne
  `renewal_succeeded`, accepté seulement si :
  - elle vient de son abonnement Stripe actuel (une autre ne renouvelle
    rien et ne la met jamais en impayé) ;
  - la période payée (`renewalOf`, début de la ligne récurrente, hors
    prorata ; une ligne introuvable ou en double n'accorde rien) est la
    sienne ;
  - elle est payée avant la fin de sa grâce (8 jours après l'échéance, même
    sans échec reçu) et reçue dans l'heure qui suit ;
  - elle n'a pas résilié à la fin de cette période ;
  - le montant est celui de la baisse programmée pour cette échéance (qui
    s'applique alors) ou le sien (la baisse attend l'échéance suivante).
    Un autre montant n'accorde rien (`rejected`) et ouvre sa grâce : ses
    droits ne dépassent jamais une période impayée.

  La nouvelle période finit là où Stripe la fait finir. Un échec
  (`invoice.payment_failed`) donne `renewal_failed` : droits gardés pendant
  la grâce, 8 jours après la fin de période (Stripe relance pendant une
  semaine à partir d'une première tentative environ une heure après
  l'échéance). Un succès l'emporte sur un échec de la même seconde.
  L'horloge termine l'abonnement une heure après la fin de la grâce : un
  paiement fait avant, livré dans l'heure, renouvelle encore ; au-delà, il
  est mis de côté pour rapprochement. Réglage Stripe : relances sur une
  semaine au plus, puis annulation de l'abonnement (« Smart Retries »).

- **Anciennes lignes payées sans abonnement Stripe** (paiements des lots
  précédents) : rien ne les renouvelle. À inventorier et reprendre avant la
  mise en ligne.
- **L'abonnement suit son offre** : après chacune de ses actions, après un
  paiement appliqué (même relivré), puis à chaque passage de l'horloge, les
  abonnements qu'un nouveau a remplacés (changement de cadence) sont
  annulés, et eux seuls ; son abonnement Stripe reprend le montant et
  la formule de son prochain renouvellement (la baisse programmée, sinon la
  sienne), sans prorata (le moteur a déjà fait payer une montée), et
  s'arrête en fin de période si elle a résilié, relu après chaque écriture
  (une écriture plus ancienne arrivée en dernier est corrigée aussitôt).
  Une offre terminée annule son abonnement Stripe. Un paiement mis de côté
  annule l'abonnement qu'il vient de créer, jamais un des siens. Un abonnement annulé dans Stripe pendant que son offre court, ou en avance
  sur sa période payée (un renouvellement payé trop tard ou perdu), est
  journalisé « to reconcile » : rien n'y est écrit ni annulé (même une fois
  son offre terminée, s'il est à jour de paiement chez Stripe), la reprise
  se fait à la main. Sa carte n'est jamais écrite par le serveur : Checkout la
  donne à son abonnement, le portail la change.
- **Factures** : `listInvoicesAction()` donne aussi `pdfUrl`, le PDF de la
  facture Stripe, ou `null` (paiement simulé). Les mentions de l'émetteur et
  la TVA se règlent dans Stripe.
- **À rapprocher à la main** : un paiement qui n'accorde rien (`staged`,
  `rejected` : changement expiré, période déplacée) est journalisé « to
  reconcile » ; le rembourser dans Stripe si besoin. Chaque cas (paiement
  mis de côté, abonnement décalé) est aussi envoyé par e-mail à
  `PROBLEM_REPORT_TO` (identifiants seulement) ; un abonnement décalé est
  renvoyé à chaque passage de l'horloge tant qu'il n'est pas rapproché.
  Pour les paiements, chaque rejeu utilise la même clé d’envoi, calculée
  sur le type Stripe et l’identifiant de l’objet facturé. Un nouvel identifiant
  de livraison Stripe ne crée donc pas une nouvelle alerte chez Resend
  [pendant 24 h](https://resend.com/docs/dashboard/emails/idempotency-keys).
  Un autre paiement du même établissement a sa propre clé. L'envoi reste
  au mieux des possibilités, sans relance automatique dédiée ni garantie
  au-delà de cette période.
- **Webhook** : `POST /api/billing/stripe`, événements
  `checkout.session.completed`, `checkout.session.expired`, `invoice.paid`,
  `invoice.payment_failed`. Signature
  Stripe vérifiée (5 minutes de tolérance). Les autres événements sont
  acquittés sans effet.
- **Hors lot** : TVA calculée, codes promo.
