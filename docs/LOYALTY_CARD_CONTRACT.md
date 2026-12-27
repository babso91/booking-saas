# Apparence de la carte de fidélité : contrat servi

Migration : `supabase/migrations/20270112100000_loyalty_card_look.sql`.
Un réglage par activité ; `null` : la carte standard. Les listes fermées et
les bornes sont dans `src/features/loyalty/card/schemas.ts`.

## Pro (`src/features/loyalty/card/actions.ts`)

| Action                                            | Réponse             |
| ------------------------------------------------- | ------------------- |
| `getLoyaltyCardAction()`                          | `{ look, version }` |
| `setLoyaltyCardAction({ look, expectedVersion })` | `{ look, version }` |

- `expectedVersion` vaut 0 avant le premier enregistrement ; sinon
  `version_conflict`. Renvoyer la même apparence réussit toujours.
- Mêmes droits que le programme de fidélité.
- `logo` : une de ses photos prêtes (envoi avec `purpose: "logo"`), sinon
  `site_asset_unavailable`. Retirée depuis : `logo` revient à `null`.
  La transparence est conservée. Aperçu : `/api/sites/photos/:id/480`.

## Espace de la cliente ou du client

| Route                                                     | Réponse                             |
| --------------------------------------------------------- | ----------------------------------- |
| `GET /api/client-hub/businesses/:businessId/loyalty/card` | `{ look }`                          |
| `GET …/loyalty/card/logo`                                 | WebP 480, `no-store`, 404 sans logo |

Site publié ou non. Rien n'est lisible sans session. Pas de Wallet.
