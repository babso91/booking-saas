# Verre du dashboard professionnel

## Provenance et licences

Le dashboard part de `fdbca64d` et intègre `integration/backend-1611` à `c106a80b`. Les deux points de distribution ci-dessous appartiennent au même projet. Les notices reproduisent la licence MIT complète de Bilal Abdullah Gürşen (2026), également conservée [avec le code](../src/components/liquid-glass/LICENSE).

- [bilalgursen/liquid-glass](https://github.com/bilalgursen/liquid-glass) fournit le moteur, le rendu des surfaces et la capture du décor (`engine.ts`, `glass-layer.tsx`, `dom-snapshot.ts`, reprise depuis `363e299`). [Licence MIT du dépôt](../licenses/bilalgursen-liquid-glass-MIT.txt).
- Le [site de la bibliothèque](https://liquidglass.onemorethink.dev/docs) distribue les composants, dont la roulette de date et d’heure (`glass-date-reel.tsx`, reprise depuis `5dca4ea`). [Licence MIT des composants](../licenses/liquidglass.onemorethink.dev-MIT.txt).

Les dépendances directes `@ui-sdk/core` et `@ui-sdk/react` sont épinglées à `0.1.0-beta.13`, sous licence Apache-2.0. Les quatre fichiers de bibliothèque gardent leurs directives de typage d’origine et sont exclus du formatage et du lint applicatifs.

## Navigation

Relief soulève le contour autour de l’icône active. Orbite creuse une encoche sous la sphère et atténue les icônes qu’elle survole. Les deux modes partagent le tracé du bord et de la découpe, y compris aux extrémités. Vérifier les cinq positions au clavier, le trajet de Plus à Aujourd’hui, la zone tactile au-dessus de la barre et les actions flottantes dans Carnet et Écrin.

## Rendu

CrystalProvider limite le rendu à Glass. Chaque composant place Crystal parmi ses enfants. Le moteur WebGL2 est partagé et chargé à la demande. Aucun balayage global des contrôles pour y injecter du verre. Le moteur conserve ses propres observateurs de géométrie, de thème et de contenu. Les cartes échantillonnent le décor et les barres flottantes peuvent lire le contenu derrière elles. Les contrôles imbriqués dans un panneau optique conservent leurs couleurs CSS. Les actions pleines et les états de rendez-vous à fort contraste utilisent un matériau teinté. Les grilles denses de semaine restent légères.

Le CSS reste actif jusqu’à la première image et en cas de perte du contexte. La réduction des animations, la réduction des transparences, les couleurs forcées et le mode Économie évitent le montage WebGL. Haute active les reflets au pointeur sur davantage de surfaces. Les changements de thème conservent le masque d’encre existant.

## Réglages et dates

Les réglages passent par le contrat Finish par adhésion. Dans la démo, le paramètre verre encode uniquement les réglages optiques et le ruban. Aucun changement de schéma SQL. Le jour d’ancrage vient du contrôleur existant. Le ruban défile sur 14 jours de chaque côté, se recentre après sélection et conserve le choix par bouton. Le bouton Aller à une date ouvre une roulette française. Dans la fiche de rendez-vous, le choix en heure locale par pas de cinq minutes est appliqué au formulaire après confirmation, sans enregistrer le rendez-vous. La validation serveur et les contrôles d’heure ambiguë restent inchangés.

## Vérification

Lancer npm run dev -- --webpack -H 127.0.0.1 -p 4881. Ouvrir /apercu/dashboard?apparence=atelier.glass.standard.-.ecrin&fond=universe&onglets=orbit&lumiere=dark&vue=agenda puis essayer classique, studio et carnet. Les réservations de la démo sont fictives. Vérifier le premier rendu, les flèches du clavier, Échap dans une fiche, la sélection d’un autre jour, la lumière sombre et le retour depuis Apparence. Tester aussi une photo, la perte du contexte et le défilement sur un appareil physique avant diffusion. Pour comparer le coût graphique sur un même téléphone, rejouer le même trajet en Automatique et en Économie.
