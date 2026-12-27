# Essai de 14 jours et arrêt de la page

Migration `20270111100000_free_trial.sql`, à poser avec le reste des paiements.

## Décidé

- 14 jours offerts, sans carte, à partir de la première ouverture de la page.
- À la fin, arrêt automatique, avec une proposition de continuer en payant.
- Pendant l'essai, une petite case propose de payer avant la fin.
- Rien n'est prélevé sans accord.

## Ouverture

Aucun essai ne démarre tant que les abonnements ne peuvent pas être payés : sinon une
page s'arrêterait sans moyen de la rouvrir. Le jour où Stripe est branché et vérifié,
tout de suite après, une seule fois, dans le SQL Editor : `select private.open_trials();`. Les pages déjà
ouvertes reçoivent alors 14 jours à partir de ce jour-là, les suivantes à leur ouverture.

## Règles

1. **Départ**, une fois les abonnements ouverts : la première publication de la page, ou la première réservation reçue
   sans page publiée. Avant, rien ne court.
   Dépublier ou republier ne relance jamais l'essai. Un essai par compte
   propriétaire, pas par établissement.
2. **Arrêt** : plus de nouvelle réservation, demande ni inscription en liste
   d'attente depuis la page. Tout le reste continue : rendez-vous pris, leurs
   rappels, déplacements et annulations, agenda, clients, export. Rien n'est
   supprimé. Un paiement de rendez-vous déjà ouvert va à son terme.
   L'arrêt se lit à l'heure, sans attendre une tâche automatique.
3. **Payer pendant l'essai** : la carte est donnée maintenant, le premier
   prélèvement se fait à la fin des 14 jours. Aucun jour perdu. Changer de
   formule avant ce prélèvement ne coûte rien non plus. Stripe demanderait au
   moins 48 h d'avance (à vérifier en mode test) : dans les 50 dernières heures, le prélèvement est
   immédiat et la période payée commence ce jour-là. L'écran le dit avant.
4. **Payer après l'arrêt** : prélèvement immédiat, la page rouvre au paiement
   vérifié.
5. **Comptes déjà existants** au moment de la migration, dont celui de la
   testeuse : jamais arrêtés par l'essai.
6. **E-mails** : 3 jours avant la fin, puis le jour de l'arrêt. Aucun si la
   carte est déjà donnée. Ils partent avec `/api/cron/platform`.
7. **Résiliation** : la page prend des réservations encore 7 jours après la
   période payée, puis s'arrête. **Impayé** : elle s'arrête à la fin de la grâce
   déjà prévue (8 jours avec Stripe).

## Pour les écrans

`getBillingSummaryAction()` ajoute `trial`, `null` hors essai :

```ts
trial: {
  state: "not_started" | "running" | "secured" | "ended";
  endsAt: string | null; // null avant l'ouverture de la page
  chargesImmediately: boolean; // moins de 50 h, ou essai terminé
} | null;
bookingStopsAt: string | null; // quand la page s'arrête, ou s'est arrêtée
```

- `secured` : la carte est donnée, la suite est assurée. La case disparaît.
- `ended` ici veut dire « page arrêtée », à la différence de `state: "ended"`.
- Même parcours : devis, confirmation, `startPaymentAction`.
- Réservation arrêtée : code public `booking_paused`, et `isBookingPaused(client, slug)`
  dès la lecture de la page, pour ne pas laisser choisir un créneau. Le message public
  ne parle jamais d'essai ni de paiement.

## Retours des pros

`giveFeedbackAction` garde deux questionnaires, réservés au ou à la propriétaire
et toujours facultatifs. Tout est vide : « pas maintenant ».

- Fin d'essai, à montrer quand `trialFeedbackDue` est vrai (essai terminé, payé
  ou non) : `{ kind: "trial", answer: "loved" | "mixed" | "disliked", liked, disliked, note }`.
- Départ : `{ kind: "leaving", answer, note }`. Avec `missing`, `note` répond à
  « Il te manque quoi ? ».

Les lire, dans le SQL Editor de Supabase :

```sql
select f.created_at, b.name, f.kind, f.answer, f.liked, f.disliked, f.note
from private.platform_feedback f join public.businesses b on b.id = f.business_id
where coalesce(f.answer, f.liked, f.disliked, f.note) is not null
order by f.created_at desc;
```

## Formule pendant l'essai

Core, avec un aperçu de Signature que seul le ou la pro voit.
