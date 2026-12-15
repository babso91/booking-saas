# Devis express & réservations multi-prestations / multi-personnes (Groupe, Mariage, Sur-mesure)

## Objectif produit

Débloquer les prestations composées et de groupe sans quitter Higani :

- **Mariage & événement** (ex. _Mariée + 3 invitées + essai_, maquillage / coiffure) ;
- **Combinaisons multi-prestations** (ex. _Dépose + Pose complète + Nail art_) ;
- **Multi-sujets / multi-séances** (ex. _2 chiens même foyer_, _Projet tatouage 2 séances_, _Detailing + céramique + intérieur_, _Intervention terrain + pièces_).

## Architecture (0 migration SQL, prêt jour 1)

- **Moteur de calcul pur** : `src/features/group-quotes/model.ts` — lignes `{ label, category, peopleCount, unitPriceCents, unitDurationMinutes }`, remise forfaitaire ou %, arrhes (L214-1) / acompte / sans acompte, validité en jours, 6 modèles métiers en 1 clic, message prêt à envoyer par SMS / WhatsApp / e-mail.
- **Jeton signé infalsifiable (HMAC-SHA256)** : `src/features/group-quotes/signing.ts` — le serveur signe le devis (`createSignedQuoteLinkAction`, protégé par `runBusinessAction`) et le vérifie en temps constant (`timingSafeEqual`) sur `/devis/[token]`. Le client ne peut ni modifier un prix ni prolonger une date d'expiration.
- **Écran pro multi-univers** : `/app/quotes` (`src/app/(dashboard)/app/quotes/page.tsx`) — utilise exclusivement les variables sémantiques Higani (`bg-paper`, `bg-paper-raised`, `text-ink`, `bg-signature`, `text-on-signature`, `border-line`) et s'adapte automatiquement aux 4 styles (`Classique`, `Studio`, `Écrin`, `Carnet`) en clair et sombre.
- **Page client publique** : `/devis/[token]` (`src/app/(public)/devis/[token]/page.tsx`) — récapitulatif clair ligne par ligne, mention légale arrhes L214-1 / acompte, impression propre, et bouton d'acceptation vers `/b/[slug]`.
