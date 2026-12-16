# Adresse publique permanente (point 30)

Le QR d'une pro porte `https://higani.com/Q/<CODE>`. Le code est son identité stable ; la destination est résolue à chaque passage. Migration : `20261129100000_permanent_address.sql`.

## Identité

- **Code** : 10 caractères, `A-Z` sans I, L, O, U et `2-9`, en majuscules, tiré au hasard, sans lien avec le slug ni l'id. Un par établissement, existants compris. Ce n'est pas un secret.
- **Adresses** : `private.business_slugs` garde l'adresse actuelle et toutes les anciennes.
- Les lignes ne changent ni ne se suppriment : seul le lien vers l'établissement se vide à sa suppression. Un code ou une adresse n'est donc jamais réattribué, même par le service.

## Lecture pour l'interface

- `readPublicAddress(client, businessId)` → `{ code }` (`src/features/public-address/data.ts`, RPC `business_public_address`). Propriétaire et admin ; sinon `forbidden`.
- `permanentAddress(code)` → l'URL à imprimer (`address.ts`, utilisable dans le navigateur). L'origine `higani.com` ne suit jamais l'hôte de l'application.

## `GET /Q/<code>`

`/Q/` en majuscule, code insensible à la casse. Redirection temporaire (307), aucun suivi, aucun appel externe pendant le scan.

| Situation                                          | Destination                    |
| -------------------------------------------------- | ------------------------------ |
| Son domaine est opérationnel                       | `https://<son domaine>/`       |
| Sinon                                              | `NEXT_PUBLIC_APP_URL/b/<slug>` |
| Code inconnu, mal formé, ou établissement supprimé | Page neutre de `/b/…`, 404     |

**Opérationnel** : domaine `active`, dernier contrôle réussi (DNS et HTTPS) il y a moins de 2 h, aucun contrôle raté depuis (2 min de grâce pour un contrôle en cours), `SITE_DOMAINS_ENABLED=true`, et nom qui n'est pas l'un des nôtres. Si les contrôles s'arrêtent, tous les QR reviennent à l'adresse Higani.

Le code ne dépend que de l'existence de l'établissement : ni de la publication du mini-site, ni de l'ouverture des réservations. Le retrait volontaire d'une activité reste à traiter quand il existera.

## Adresses `/b/<slug>`

- Une ancienne adresse retrouve l'établissement (`private.business_id_by_slug`) : la page redirige vers l'actuelle en gardant la requête (`?prestation=…`), les API répondent.
- `slug` et `id` ne sont plus modifiables directement par les comptes ; le service peut encore écrire un slug (sans la limite de 10), jamais celui d'un autre. Une future colonne de `businesses` que la pro modifie doit recevoir son `grant update`.
- `rename_business_slug(business_id, expected_slug, slug)`, propriétaire seule : `slug_taken`, `slug_reserved`, `invalid_input`, `context_changed` (autre onglet), `rate_limited` (10 adresses distinctes au plus par établissement, l'actuelle comprise, car chacune est réservée pour toujours ; reprendre une des siennes ou garder l'actuelle ne consomme rien). Aucun écran.
- Après un changement, un domaine personnalisé peut servir l'ancien slug une minute (cache d'hôte) et répondre 404.
- La demande de liste d'attente lit encore le slug actuel seulement : un onglet ouvert avant le changement doit être rechargé.
- Une réservation dont la réponse s'est perdue n'est pas reproposée après un changement d'adresse.
- Sur un domaine personnalisé, `/b/<ancienne adresse>` répond 404 (le code et l'adresse Higani, eux, fonctionnent).
- `rate_limited` affiche aujourd'hui « réessayer dans quelques minutes » : texte à prévoir avec l'écran.

## Contrôle des domaines

`site_domains_claim` attribue les domaines à tour de rôle, sans partage entre passages simultanés et au plus une fois par 50 min. Un contrôle raté attend son tour. Un passage traite des lots de 25 pendant 30 s. Pour aller plus vite : appeler `/api/cron/domains` plus souvent ou en parallèle (et baisser `EVERY_SECONDS` pour recontrôler plus souvent).

Un domaine passé en `error` n'est pas recontrôlé seul : la pro relance la vérification (comportement antérieur).

Programmer le passage toutes les 15 à 30 min : à une fois par heure, un seul passage manqué peut dépasser les 2 h.

## Plus tard (décidé, pas développé)

- Rétablir seul un domaine après une panne temporaire, une fois sa propriété, son DNS et son HTTPS revérifiés, sans intervention de la pro.
- Une exception administrative sécurisée à la limite de 10 adresses.

## Avant d'ouvrir le téléchargement aux vraies pros

- **Code (fait)** : `higani.com` et `www.higani.com` sont des hôtes de la plateforme sans réglage (`PERMANENT_HOSTS`). Sur ces hôtes, l'application ne sert que `/Q/<code>` (et `/_next/`), sans session ; tout autre chemin part en 307 vers le même chemin sur `NEXT_PUBLIC_APP_URL` (`permanent-host.ts`). Si l'application elle-même vit sur `higani.com`, ce tri s'efface.
- **Reste (hors code)** : rattacher `higani.com` et `www.higani.com` au projet Vercel de l'application, puis faire pointer leur DNS vers Vercel, et vérifier un vrai scan.
- **Domaines personnalisés seulement** : `/api/cron/domains` doit être programmé (toutes les 15 à 30 min) et vérifié avant d'activer `SITE_DOMAINS_ENABLED`. Le QR n'en dépend pas : sans contrôle récent, il mène à l'adresse Higani.
- **Quand la landing vivra sur `higani.com`** : elle reprend la racine, et `/Q/*` doit continuer de mener à l'application.
