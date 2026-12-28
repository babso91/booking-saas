# Apparence des e-mails d'un établissement : contrat proposé

État : proposition, relue par l'interface. Rien n'est écrit côté serveur, aucune migration n'existe.

Un réglage par établissement ; `null` : le modèle par défaut. Modifiable par la personne
propriétaire et les accès complets, comme la carte de fidélité.

## Le réglage

```ts
type EmailLook = {
  v: 1;
  /** Même forme que la carte de fidélité, sauf `layout` (ci-dessous). */
  card: EmailCardLook;
  /** #rrggbb, le fond derrière la carte. */
  background: string;
  patternedBackground: boolean;
  /** Petite ligne sous le nom, 34 caractères. */
  line: string | null;
  style: "billet" | "affiche" | "lettre";
  /** La carte en haut de l'e-mail. */
  showCard: boolean;
  /** Prénom ou nom court, 24 caractères. null : le nom de l'établissement. */
  signature: string | null;
  /** null : la phrase de base. */
  phrases: {
    confirmation: string | null;
    reminder: string | null;
    changed: string | null;
    cancelled: string | null;
    slotFreed: string | null;
    refunded: string | null;
  };
  /** Identifiants renvoyés par l'envoi d'images. null : sans cette image. */
  images: {
    cardGif: string | null;
    cardWebp: string | null;
    still: string | null;
    frieze: string | null;
    motif: string | null;
    /** Le motif répété derrière l'e-mail. */
    background: string | null;
  };
};
```

- `card` reprend `src/features/loyalty/card/schemas.ts`. Seule la liste `layout` diffère, dans
  le schéma des e-mails uniquement : `partout` et `geante` en plus, `discret` refusé (l'écran le
  convertit en `centre` quand il reprend la carte de fidélité). Le logo reste `card.logo` : une
  de ses photos prêtes, comme aujourd'hui.
- La carte de fidélité garde son propre réglage pour l'instant. Même forme : l'écran peut
  proposer « reprendre ma carte de fidélité », et les réunir plus tard ne demandera pas de
  changer les données.
- Phrases, signature, `line` et `card.name` : texte simple, une ligne, espaces de bord retirés, 200 caractères au
  plus par phrase. Vide devient `null`. Une adresse web est refusée (`validation_error`) : ces
  e-mails partent de l'adresse de Higani.
- Une fermeture imprévue garde ses propres mots : la phrase « annulation » ne les remplace pas.

## Actions (`src/features/notifications/look/actions.ts`)

| Action                                          | Réponse             |
| ----------------------------------------------- | ------------------- |
| `getEmailLookAction()`                          | `{ look, version }` |
| `setEmailLookAction({ look, expectedVersion })` | `{ look, version }` |

`expectedVersion` vaut 0 avant le premier enregistrement. Renvoyer le même réglage réussit
toujours. `look: null` revient au modèle par défaut.

| Code                      | Quand                                                          |
| ------------------------- | -------------------------------------------------------------- |
| `validation_error`        | forme, longueur, couleur ou adresse web ; voir `fieldErrors`   |
| `forbidden`               | pas les droits                                                 |
| `version_conflict`        | enregistré ailleurs entre-temps : relire puis réessayer        |
| `site_asset_unavailable`  | logo retiré ou pas prêt                                        |
| `email_image_unavailable` | une image citée n'existe pas, ou n'est pas à cet établissement |

## Images

`POST /api/email-look/images/:kind` (`cardGif`, `cardWebp`, `still`, `frieze`, `motif`,
`background`), une
image par requête, le fichier dans le corps. Réponse : `{ id, src }`.

| Image        | Format      | Poids max | Largeur max |
| ------------ | ----------- | --------- | ----------- |
| `cardGif`    | GIF animé   | 1 Mo      | 600 px      |
| `cardWebp`   | WebP animé  | 900 Ko    | 1 200 px    |
| `still`      | PNG ou JPEG | 300 Ko    | 1 200 px    |
| `frieze`     | PNG ou JPEG | 200 Ko    | 1 200 px    |
| `motif`      | PNG         | 100 Ko    | 600 px      |
| `background` | PNG         | 100 Ko    | 600 px      |

- Le serveur vérifie le vrai format, les dimensions et le nombre d'images animées (90 au plus).
- Refus : 403 sans les droits, 413 trop lourd, 422 illisible ou mauvais format, 429 au-delà de
  50 envois par jour.
- Ordre : envoyer les images, puis enregistrer le réglage avec leurs identifiants. Les mêmes
  identifiants peuvent resservir : changer une phrase ne demande aucune nouvelle image.
- `cardWebp` est facultatif : le GIF suffit.
- `GET /api/email-images/:id`, sans connexion : identifiant tiré au hasard, rien de personnel
  dans l'adresse, réponse gardée un an en cache. Une image ne change jamais : un nouvel
  enregistrement donne de nouvelles adresses, un e-mail déjà envoyé garde les siennes.
- Une image jamais enregistrée est supprimée après un jour. Une image remplacée est gardée
  douze mois, puis supprimée : un e-mail plus ancien montre alors son texte de remplacement.

## À l'envoi

- Le worker lit le réglage une fois par établissement et par passage, à côté des « infos
  pratiques ». La réclamation des e-mails ne change pas.
- `renderEmail` et `renderRefund` reçoivent `look: EmailLook | null`, et les adresses complètes
  des images. L'e-mail « place libérée » reçoit la même chose.
- Réglage absent, illisible ou lecture en échec : modèle par défaut, l'e-mail part.
- Reprise : les e-mails de rendez-vous et de remboursement sont déjà figés à leur premier envoi,
  donc identiques. « Place libérée » n'est pas figé aujourd'hui : à traiter dans ce lot.
- Adresse, heure et bouton « Gérer ou annuler » ne sont pas réglables. L'e-mail reste lisible
  sans aucune image.

## À décider

1. **Durée de garde des images remplacées** : douze mois proposés, l'interface est d'accord. Elles occupent le stockage
   gratuit, 2,6 Mo au plus par changement d'apparence, rien pour une phrase.
2. **Migration** : une table, un espace de stockage privé et leurs fonctions. Elle n'est écrite
   qu'avec l'accord de Babso, puis posée séparément.
