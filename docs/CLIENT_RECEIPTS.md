# Documents PDF des clients

Migration 20261223100000, autonome sur 2aea4f7a pour les visites. Installer après 20261221100000 pour les versements. Si Connect arrive après, réexécuter la définition idempotente du déclencheur deposit_document avant d’ouvrir les paiements. Pas de rattrapage des rendez-vous historiques. La facturation des abonnements Higani est indépendante. Les quatre branches partagent un fichier de types à régénérer après consolidation.

## Émission

- Au passage à confirmed d’un versement validé par Connect, un reçu précise la nature de l’avance, sa date et son montant. Un SetupIntent ou un paiement tardif à rembourser ne produit aucun reçu. Seul livemode vrai donne un reçu de versement réel. Un test ou une origine indéterminée produit une simulation explicitement signalée.
- Une prestation terminée produit une attestation. Un carnet consommé affiche la séance sans facturer une deuxième fois. L’absence ne produit rien. Le statut terminé ne prouve aucun règlement sur place.
- Pour une prestation B2C en euros, le propriétaire peut activer les factures nominatives en enregistrant au préalable les deux profils vérifiés. Une avance réelle déjà identifiée est déduite une seule fois. La numérotation F-000001 progresse sous verrou par établissement au moment de figer les données. Un échec de rendu reprend le même numéro. La date d’émission est celle de création du document dans le fuseau de l’établissement. Aucune hypothèse sur le paiement du solde.
- Les documents privés sont figés à l’événement. Les modifications ultérieures du catalogue et des profils ne réécrivent pas les montants ou les identités. Aucun PDF ni lien public dans Storage.

## Contrat professionnel

RPC authentifiée receipt_profile(p_business_id, p_profile, p_client_id?). Le propriétaire déclare les champs suivants après vérification. La validation de forme ne remplace pas celle d’une identité.

- Sans p_client_id, objet verified vrai, name (dénomination complète avec statut), address, siren, details (immatriculation et mentions propres à l’entreprise), vatRateBps (210, 550, 1000 ou 2000) et vatNumber français. La valeur zéro sans numéro de TVA est réservée à la franchise en base relevant de l’article 293 B. Désactiver les factures suivantes avec verified vrai et enabled faux.
- Avec p_client_id, objet verified vrai, name et address de facturation du particulier. Un seul taux par établissement et une seule prestation au prix global TTC, options comprises. N’activer que pour ce cas et si la numérotation est cohérente avec la comptabilité de l’émetteur.
- receipt_read(p_business_id, p_appointment_id, p_kind) est réservé au propriétaire et aux administrateurs de cet établissement. Les types sont deposit et visit. L’absence de document renvoie null.

## Distribution et exploitation

Planifier GET ou POST /api/cron/client-receipts avec CRON_SECRET. Dix travaux au plus par passage, cinq tentatives séparées de cinq minutes, lecture concurrente avec SKIP LOCKED. HTTP 503 si un rendu échoue. Les travaux encore en erreur sont à examiner, même en cas de caractère que la police latine ne sait pas représenter. Les identifiants de bail empêchent d’écraser un PDF déjà enregistré. Le moteur Node charge la police locale Noto Sans et ne télécharge aucune ressource.

La route GET /api/client-hub/receipts?businessId=…&appointmentId=…&kind=visit reprend les cookies, l’en-tête de compte et les droits de lecture du rendez-vous, y compris après retrait. Le résultat JSON data contient id, kind, state (pending, ready ou review) et base64. Pour ready, vérifier le compte courant comme dans les autres vues du Hub puis créer un Blob de type application/pdf et révoquer son URL après utilisation. Les écrans et l’envoi de pièces par e-mail ne sont pas inclus.

## Limites avant exploitation

Cette version ne couvre ni les factures B2B, ni les avoirs après modification, ni les taux mixtes, ni la facturation électronique réglementée. Avant activation, valider le régime de TVA, les mentions applicables à la profession, la numérotation, la politique d’archivage indépendant avant effacement et le traitement des remboursements. Aucune promesse de conformité universelle. [Repères du ministère de l’Économie](https://www.economie.gouv.fr/entreprises/gerer-son-entreprise-au-quotidien/gerer-sa-comptabilite-et-ses-demarches/mentions-obligatoires-dune-facture-tout-savoir).
