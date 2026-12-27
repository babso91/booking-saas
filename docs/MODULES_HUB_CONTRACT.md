# Contrat — Hub « Mes modules par métier » (`/app/modules`)

## Objectif

Fournir un **point d'entrée unique et lisible** pour activer et configurer les 11 modules livrés par la Triade sans jamais alourdir la navigation principale : chaque pro choisit son **profil d'activité** en 1 clic (_Beauté & Ongles_, _Coiffure_, _Bien-être & Massage_, _Studio créatif & Tatouage_, _Domicile & Terrain_) et voit d'abord les modules qui lui correspondent.

## Thématisation

100 % tokens sémantiques Higani (`bg-paper`, `bg-paper-raised`, `bg-sand`, `text-ink`, `text-ink-soft`, `text-ink-muted`, `border-line`, `bg-accent-soft`, `text-accent-strong`, `bg-signature`, `text-on-signature`, `font-display`) → compatible nativement avec **Classique**, **Studio**, **Écrin** et **Carnet** (Clair, Sombre et Glass).

## Modules référencés (0 migration SQL)

- `/app/settings/payments` — Acomptes, arrhes & empreinte CB (`#196` + `#199`)
- `/app/settings/sms` — Rappels SMS Brevo & expéditeur (`#189` + `#190`)
- `/app/settings/travel` — Mode Domicile / Terrain & tournées (`#186`)
- `/app/requests` — Validation manuelle & photos clients (`#187`)
- `/app/packages` — Carnets de séances & temps de pose (`#197` + `#200`)
- `/app/services/photos` — Photos par prestation (`#205`, Point 38)
- `/app/growth` — Cartes cadeaux & avis Google J+1 (`#192`)
- `/app/clients/import` — Import CSV clients Planity/Excel (`#188`)
- `/app/settings/ical` — Synchro Apple Calendrier & Outlook (`#194`)
- `/app/clients/factures` — Factures clients PDF facultatives (`#198`)
- `/app/onboarding-kit` — Kit démarrage 10 min & messages prêts à copier (`#193`)
