# Documents PDF des clients

Migration 20261223100000, autonome sur 2aea4f7a pour les visites. Installer après 20261221100000 pour les versements. Si Connect arrive après, réexécuter la définition idempotente du déclencheur deposit_document avant d’ouvrir les paiements. Pas de rattrapage des rendez-vous historiques. La facturation des abonnements Higani est indépendante. Les quatre branches partagent un fichier de types à régénérer après consolidation.

## Choix du prestataire

Dans le répertoire des clients, le propriétaire ouvre « Factures clients ». Le réglage est désactivé par défaut pour chaque établissement, y compris si un profil existait avant cette révision. Avant toute activation, « Voir un exemple de facture » ouvre un PDF fictif généré par le même moteur, sans consulter les dossiers clients ni consommer un numéro. Le propriétaire active l’interrupteur, vérifie ses mentions et son régime de TVA puis confirme avec « Activer les factures ». Le choix ne dépend ni d’un appareil ni de l’abonnement Higani.

Avant de terminer une prestation, ouvrir « Coordonnées de facturation et PDF » dans la fiche du client et vérifier son nom et son adresse. Enregistrer ces coordonnées ne déclenche jamais une activation. La même page donne accès aux documents de ce client, par groupe de dix, et au téléchargement privé des PDF prêts. Seul le propriétaire voit ces réglages. Le lien de téléchargement requiert une session et une nouvelle vérification des droits.

Pour arrêter, couper l’interrupteur et confirmer avec « Désactiver les factures ». Les prochaines visites terminées ne créent alors ni facture ni attestation. Les documents déjà émis, même en file de rendu, leurs numéros et les coordonnées restent conservés. Une réactivation reprend la séquence sans rattraper les visites passées. Le reçu d’un versement confirmé reste indépendant et ne reprend pas les coordonnées de facturation désactivées.

Le prestataire reste responsable de la remise des pièces requises. En France, pour les services aux particuliers, la [note prévue par l’article 1 de l’arrêté du 3 octobre 1983](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032459194) est obligatoire dès 25 € TTC et sur demande en dessous. La mise en file d’un PDF ne vaut pas remise au client. Prévoir son propre circuit si nécessaire, en particulier avant paiement.

## Effacement du profil de facturation

La migration `20261227100000_receipt_buyer_erasure.sql` nécessite les tables et fonctions du 23 décembre, ainsi que l’effacement CRM existant. Elle ne modifie ni les types publics ni le choix du prestataire. La désactivation de la facturation reste réversible.

Quand le CRM valide un effacement, la transaction retire aussi le profil modifiable de cet établissement. Une écriture concurrente attend le verrou de la fiche cliente. Si l’effacement aboutit le premier, l’enregistrement échoue. Si la saisie aboutit en premier, l’effacement la retire. La lecture et l’écriture d’un profil effacé renvoient le code `42501`, comme pour une fiche introuvable. L’ancien lien de réglages renvoie donc une page introuvable.

La migration retire également les profils résiduels dont la fiche est déjà marquée comme effacée. Avant toute application distante, faire valider par Cloud et Babso le périmètre et le décompte suivant, sur sauvegarde vérifiée. Après application, le résultat attendu est zéro.

```sql
select count(*) as profils_residuels
from private.receipt_buyers b
join public.clients c on c.id=b.client_id and c.business_id=b.business_id
where c.erased_at is not null;
```

Les documents figés, y compris les rendus en attente, restent nominatifs lorsqu’ils l’étaient déjà. Les droits de consultation des pièces historiques, la numérotation et le profil de l’établissement restent inchangés. Cette migration ne traite pas la durée de conservation des archives. En cas d’écart, suspendre la pose et vérifier les résultats. Un retour à la version précédente de l’application ne reconstitue pas les données effacées.

## Émission

- Au passage à confirmed d’un versement validé par Connect, un reçu précise la nature de l’avance, sa date et son montant. Un SetupIntent ou un paiement tardif à rembourser ne produit aucun reçu. Seul livemode vrai donne un reçu de versement réel. Un test ou une origine indéterminée produit une simulation explicitement signalée.
- Après activation, une prestation terminée sans les éléments nécessaires à la facture produit une attestation. Un carnet consommé affiche la séance sans facturer une deuxième fois. L’absence ne produit rien. Le statut terminé ne prouve aucun règlement sur place.
- Pour une prestation B2C en euros, la facture nominative nécessite le choix explicite de l’établissement et les deux profils vérifiés. Une avance réelle déjà identifiée est déduite une seule fois. La numérotation F-000001 progresse sous verrou par établissement au moment de figer les données. Un échec de rendu reprend le même numéro. La date d’émission est celle de création du document dans le fuseau de l’établissement. Aucune hypothèse sur le paiement du solde.
- Les documents privés sont figés à l’événement. Les modifications ultérieures du catalogue et des profils ne réécrivent pas les montants ou les identités. Aucun PDF ni lien public dans Storage.

## Contrat professionnel

RPC authentifiée receipt_profile(p_business_id, p_profile, p_client_id?). Le propriétaire déclare les champs suivants après vérification. La validation de forme ne remplace pas celle d’une identité.

- Sans p_client_id, objet verified vrai, enabled explicitement vrai pour activer, name (dénomination complète avec statut), address, siren, details (immatriculation et mentions propres à l’entreprise), vatRateBps (210, 550, 1000 ou 2000) et vatNumber français. La valeur zéro sans numéro de TVA est réservée à la franchise en base relevant de l’article 293 B. Désactiver les factures suivantes avec verified vrai et enabled faux.
- Avec p_client_id, objet verified vrai, name et address de facturation du particulier. Un seul taux par établissement et une seule prestation au prix global TTC, options comprises. N’activer que pour ce cas et si la numérotation est cohérente avec la comptabilité de l’émetteur.
- receipt_settings(p_business_id, p_client_id?) renvoie le choix courant et uniquement le profil demandé au propriétaire. receipt_history(p_business_id, p_client_id, p_offset) renvoie dix lignes et un témoin de page suivante, sans octets PDF. Une réattribution du rendez-vous en coupe la lecture.
- GET /api/client-receipts?appointment=…&kind=…&id=… sert le PDF en téléchargement privé avec contrôle du propriétaire courant, de la référence et de la disponibilité. Aucun cache partagé.
- receipt_read(p_business_id, p_appointment_id, p_kind) est réservé au propriétaire et aux administrateurs de cet établissement. Les types sont deposit et visit. L’absence de document renvoie null.

## Distribution et exploitation

Planifier GET ou POST /api/cron/client-receipts avec CRON_SECRET. Dix travaux au plus par passage, cinq tentatives séparées de cinq minutes, lecture concurrente avec SKIP LOCKED. HTTP 503 si un rendu échoue. Les travaux encore en erreur sont à examiner, même en cas de caractère que la police latine ne sait pas représenter. Les identifiants de bail empêchent d’écraser un PDF déjà enregistré. Le rendu A4 associe le nom du prestataire, une rosace vectorielle et un récapitulatif du montant après avance. Le moteur Node utilise deux graisses locales de Noto Sans et la police PDF standard Times Roman. Il ne télécharge aucune ressource.

La route GET /api/client-hub/receipts?businessId=…&appointmentId=…&kind=visit reprend les cookies, l’en-tête de compte et les droits de lecture du rendez-vous, y compris après retrait. Le résultat JSON data contient id, kind, state (pending, ready ou review) et base64. Pour ready, vérifier le compte courant comme dans les autres vues du Hub puis créer un Blob de type application/pdf et révoquer son URL après utilisation. Le bouton côté espace client et l’envoi de pièces par e-mail restent à intégrer. Le propriétaire peut déjà récupérer le PDF depuis le répertoire professionnel.

## Limites avant exploitation

Cette version ne couvre ni les factures B2B, ni les avoirs après modification, ni les taux mixtes, ni la facturation électronique réglementée. Avant activation, valider le régime de TVA, les mentions applicables à la profession, la numérotation, la politique d’archivage indépendant avant effacement et le traitement des remboursements. Aucune promesse de conformité universelle. [Repères du ministère de l’Économie](https://www.economie.gouv.fr/entreprises/gerer-son-entreprise-au-quotidien/gerer-sa-comptabilite-et-ses-demarches/mentions-obligatoires-dune-facture-tout-savoir).
