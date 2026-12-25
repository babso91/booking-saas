# Essai de 14 jours : contrat proposé

Rien n'est codé. Il faut une nouvelle migration, à valider avec Babso.

## Décidé

- 14 jours offerts, sans carte, à partir de la première ouverture de la page.
- À la fin, arrêt automatique, avec une proposition de continuer en payant.
- Pendant l'essai, une petite case propose de payer avant la fin.
- Rien n'est prélevé sans accord.

## Aujourd'hui

`trialing` est permis en base mais rien ne le produit. Un nouvel établissement
est `legacy` et `active`, sans rien payer. `ended` ramène en Core et **n'arrête
pas les réservations** : la page continue gratuitement.

## Proposé, à valider

1. **Départ** : la première publication de la page. Avant, rien ne court.
   Dépublier ou republier ne relance jamais l'essai. Un essai par compte
   propriétaire, pas par établissement.
2. **Arrêt** : plus de nouvelle réservation, demande ni inscription en liste
   d'attente depuis la page. Tout le reste continue : rendez-vous pris, leurs
   rappels, déplacements et annulations, agenda, clients, export. Rien n'est
   supprimé. Un paiement de rendez-vous déjà ouvert va à son terme.
   L'arrêt se lit à l'heure, sans attendre une tâche automatique.
3. **Payer pendant l'essai** : la carte est donnée maintenant, le premier
   prélèvement se fait à la fin des 14 jours. Aucun jour perdu. Stripe demande
   au moins 48 h d'avance : dans les deux derniers jours, le prélèvement est
   immédiat et la période payée commence ce jour-là. L'écran le dit avant.
4. **Payer après l'arrêt** : prélèvement immédiat, la page rouvre au paiement
   vérifié.
5. **Comptes déjà existants** au moment de la migration, dont celui de la
   testeuse : jamais concernés.
6. **E-mails** : 3 jours avant la fin, puis le jour de l'arrêt. Aucun si la
   carte est déjà donnée.

## Pour les écrans

`getBillingSummaryAction()` ajoute `trial`, `null` hors essai :

```ts
trial: {
  state: "not_started" | "running" | "secured" | "ended";
  endsAt: string | null; // null avant l'ouverture de la page
  chargesImmediately: boolean; // moins de 48 h, ou essai terminé
} | null;
```

- `secured` : la carte est donnée, la suite est assurée. La case disparaît.
- `ended` ici veut dire « page arrêtée », à la différence de `state: "ended"`.
- Même parcours : devis, confirmation, `startPaymentAction`.
- Réservation arrêtée : code public `booking_paused`, et l'information dès la
  lecture de la page, pour ne pas laisser choisir un créneau. Le message public
  ne parle jamais d'essai ni de paiement.

## Questions ouvertes

- Quelle formule pendant l'essai : Core ou Signature ? Rien n'est figé ici.
- Un abonnement payé puis résilié, ou impayé après la relance : la page
  s'arrête-t-elle aussi ? Sinon, payer un mois puis résilier donnerait Higani
  gratuit pour toujours.
