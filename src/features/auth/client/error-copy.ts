import type { UiError, UiErrorCode } from "./call-action";

// Screen copy for every error code, in the product's "tu" voice. Short, calm
// and actionable. Raw backend, Supabase or PostgreSQL text is never shown.
export const errorCopy: Record<
  UiErrorCode,
  { title: string; message: string }
> = {
  invalid_credentials: {
    title: "Identifiants incorrects",
    message: "L’email ou le mot de passe ne correspond pas. Réessaie.",
  },
  email_not_confirmed: {
    title: "Email à confirmer",
    message:
      "Clique sur le lien reçu par email pour activer ton compte, puis reconnecte-toi.",
  },
  // Neutral and exact: neither confirms that an account exists nor promises
  // an email (none is sent when the address is already confirmed).
  email_taken: {
    title: "Déjà un compte ?",
    message:
      "Si tu as déjà commencé ton inscription avec cette adresse, connecte-toi ou reprends depuis le dernier email reçu.",
  },
  captcha_failed: {
    title: "Vérification interrompue",
    message:
      "On n’a pas pu vérifier que tu n’es pas un robot. Réessaie. Si ça continue, désactive ton bloqueur de publicités ou ton VPN sur cette page.",
  },
  rate_limited: {
    title: "Un instant",
    message:
      "Trop de tentatives d’affilée. Patiente quelques minutes et réessaie.",
  },
  booking_request_not_found: {
    title: "Demande introuvable",
    message: "Cette demande n’existe plus. Recharge la page.",
  },
  booking_request_expired: {
    title: "Demande expirée",
    message:
      "Le délai de réponse est passé : le créneau est de nouveau libre et la personne est prévenue.",
  },
  booking_request_already_decided: {
    title: "Déjà répondu",
    message: "Une réponse a déjà été donnée à cette demande.",
  },
  booking_request_terms_changed: {
    title: "Prix ou heure différents",
    message:
      "La personne a demandé cette heure et ce prix. Tu peux baisser le prix, pas l’augmenter ni changer l’heure.",
  },
  booking_request_held: {
    title: "Une demande attend ici",
    message:
      "Ce créneau est gardé pour une demande. Réponds-lui d’abord, puis réessaie.",
  },
  slug_taken: {
    title: "Lien déjà pris",
    message: "Ce lien vient d’être choisi. Choisis une des variantes.",
  },
  slug_reserved: {
    title: "Lien réservé",
    message: "Ce mot est réservé. Essaie une variante.",
  },
  beta_invitation_required: {
    title: "Bêta sur invitation",
    message:
      "L’accès se fait avec le lien personnel reçu dans ton invitation. Ouvre-le pour créer ton espace.",
  },
  reset_link_invalid: {
    title: "Lien plus valable",
    message:
      "Ce lien a déjà servi ou date de plus d’une heure. Demandes-en un nouveau pour choisir ton mot de passe.",
  },
  invitation_invalid: {
    title: "Lien non valide",
    message:
      "Ce lien d’invitation n’est pas valide. Vérifie qu’il est complet, ou demande-en un nouveau.",
  },
  invitation_expired: {
    title: "Invitation expirée",
    message: "Ce lien a expiré. Demande-nous une nouvelle invitation.",
  },
  invitation_used: {
    title: "Invitation déjà utilisée",
    message: "Ton espace a déjà été créé avec ce lien. Connecte-toi.",
  },
  invitation_email_mismatch: {
    title: "Autre adresse",
    message:
      "Cette invitation est liée à une autre adresse. Utilise celle à laquelle tu l’as reçue.",
  },
  session_revocation_failed: {
    title: "Presque fini",
    message:
      "On n’a pas pu fermer les autres connexions à ce compte. Réessaie dans un instant pour terminer.",
  },
  already_onboarded: {
    title: "Ton espace existe déjà",
    message: "Ton activité est déjà configurée. Tu peux y accéder directement.",
  },
  unauthenticated: {
    title: "Session expirée",
    message:
      "Reconnecte-toi pour continuer. Tes réponses sont conservées sur cet appareil.",
  },
  validation_error: {
    title: "Quelques informations à revoir",
    message: "Vérifie les champs indiqués puis réessaie.",
  },
  network: {
    title: "Connexion interrompue",
    message: "Impossible de joindre le serveur. Vérifie ta connexion.",
  },
  forbidden: {
    title: "Action impossible",
    message: "Cette action n’est pas disponible pour ton compte.",
  },
  internal: {
    title: "Petit contretemps",
    message: "Quelque chose n’a pas fonctionné. Réessaie dans un instant.",
  },
  // Codes of other features: never expected here, kept for exhaustiveness.
  no_business: {
    title: "Aucune activité",
    message: "Aucune activité n’est encore associée à ton compte.",
  },
  not_found: { title: "Introuvable", message: "Cet élément est introuvable." },
  business_not_found: {
    title: "Introuvable",
    message: "Cette activité n’existe pas.",
  },
  service_not_found: {
    title: "Introuvable",
    message: "Cette prestation n’est pas disponible.",
  },
  payment_required: {
    title: "Validation nécessaire",
    message: "Terminez le paiement ou la validation de la carte pour réserver.",
  },
  booking_paused: {
    title: "Réservations fermées",
    message: "Les réservations en ligne sont fermées pour le moment.",
  },
  slot_unavailable: {
    title: "Créneau indisponible",
    message: "Ce créneau n’est plus disponible.",
  },
  schedule_conflict: {
    title: "Conflit",
    message: "Ce créneau chevauche un rendez-vous ou une période bloquée.",
  },
  appointment_not_found: {
    title: "Introuvable",
    message: "Ce rendez-vous est introuvable.",
  },
  block_not_found: {
    title: "Introuvable",
    message: "Cette période bloquée est introuvable.",
  },
  client_not_found: {
    title: "Introuvable",
    message: "Cette fiche est introuvable.",
  },
  client_email_conflict: {
    title: "Adresse déjà utilisée",
    message:
      "Une autre fiche a déjà cette adresse email. Ouvre-la plutôt que d’en créer une seconde.",
  },
  phone_suggestion_stale: {
    title: "Numéro plus proposé",
    message: "Recharge la fiche pour voir la dernière proposition.",
  },
  stale_client: {
    title: "Modifiée entre-temps",
    message: "Cette fiche a changé. Recharge-la avant de réessayer.",
  },
  client_has_upcoming_appointments: {
    title: "Rendez-vous à venir",
    message:
      "Il reste un rendez-vous à venir. Annule-le d’abord, puis efface ses données.",
  },
  client_erasure_busy: {
    title: "Envoi en cours",
    message:
      "Un e-mail est en train de lui être envoyé. Réessaie dans un instant.",
  },
  client_erased: {
    title: "Données effacées",
    message:
      "Les données de cette personne ont été effacées : sa fiche ne peut plus recevoir de rendez-vous.",
  },
  note_not_found: {
    title: "Introuvable",
    message: "Cette note est introuvable.",
  },
  note_deleted: {
    title: "Déjà supprimée",
    message:
      "Cette note avait déjà été enregistrée, puis supprimée. Elle n’a pas été recréée.",
  },
  stale_note: {
    title: "Modifiée entre-temps",
    message: "Cette note a changé. Recharge-la avant de réessayer.",
  },
  service_unavailable: {
    title: "Prestation indisponible",
    message: "Cette prestation n’est pas disponible.",
  },
  stale_site_draft: {
    title: "Modifié entre-temps",
    message: "Ton site a changé ailleurs. Recharge-le avant de réessayer.",
  },
  site_business_changed: {
    title: "Autre compte connecté",
    message:
      "Ta session a changé d’activité depuis un autre onglet : rien n’a été enregistré ici, et rien n’a touché l’autre site. Recharge la page.",
  },
  site_not_found: {
    title: "Pas encore de brouillon",
    message: "Enregistre ton site avant de le publier.",
  },
  site_not_published: {
    title: "Pas encore publié",
    message: "Ce site n’est pas encore en ligne.",
  },
  site_version_not_found: {
    title: "Version introuvable",
    message: "Cette version de ton site n’existe pas.",
  },
  site_unreadable: {
    title: "Textes illisibles",
    message:
      "Certains textes ne se liraient pas. Corrige les couleurs avant de publier.",
  },
  site_asset_unavailable: {
    title: "Photo indisponible",
    message: "Une photo n’est plus disponible. Choisis-en une autre.",
  },
  email_image_unavailable: {
    title: "Image indisponible",
    message:
      "Une image de tes e-mails n’est plus disponible. Enregistre de nouveau leur apparence.",
  },
  email_image_too_large: {
    title: "Image trop lourde",
    message: "Cette image est trop lourde pour un e-mail.",
  },
  email_image_invalid: {
    title: "Image refusée",
    message: "Cette image n’est pas au format attendu.",
  },
  site_asset_in_use: {
    title: "Photo utilisée",
    message:
      "Cette photo est sur ton brouillon ou une version publiée. Retire-la, ou révoque-la.",
  },
  site_photo_not_found: {
    title: "Photo introuvable",
    message: "Cette photo n’existe plus.",
  },
  site_photo_revoked: {
    title: "Photo révoquée",
    message: "Cette photo a été révoquée. Envoie-en une nouvelle.",
  },
  site_photo_unsupported: {
    title: "Format non accepté",
    message:
      "Choisis une photo JPEG, PNG, WebP ou AVIF. Sur iPhone, choisis-la depuis la photothèque.",
  },
  site_photo_too_large: {
    title: "Photo trop lourde",
    message: "Choisis une photo de 10 Mo au plus.",
  },
  site_photo_cleanup_pending: {
    title: "Presque terminé",
    message:
      "Des fichiers de la photo n’ont pas encore pu être supprimés. Réessaie : leur suppression sera reprise.",
  },
  site_photo_invalid: {
    title: "Photo trop petite",
    message: "Choisis une photo d’au moins 320 px de côté, pas trop allongée.",
  },
  stale_service: {
    title: "Modifiée entre-temps",
    message: "Cette prestation a changé. Recharge-la avant de réessayer.",
  },
  service_deleted: {
    title: "Déjà supprimée",
    message:
      "Cette prestation avait déjà été créée, puis supprimée. Elle n’a pas été recréée.",
  },
  category_not_found: {
    title: "Catégorie introuvable",
    message: "Cette catégorie n’existe plus. Recharge ton catalogue.",
  },
  stale_category: {
    title: "Modifiée entre-temps",
    message: "Cette catégorie a changé. Recharge-la avant de réessayer.",
  },
  category_deleted: {
    title: "Déjà supprimée",
    message:
      "Cette catégorie avait déjà été créée, puis supprimée. Elle n’a pas été recréée.",
  },
  options_incomplete: {
    title: "Options à recharger",
    message:
      "Les options n’ont pas été chargées en entier ou ont changé. Recharge la prestation avant d’enregistrer.",
  },
  options_required: {
    title: "Option à choisir",
    message: "Choisis une réponse pour chaque option obligatoire.",
  },
  option_choice_unavailable: {
    title: "Option modifiée",
    message:
      "Une option choisie n’est plus proposée. Recharge la prestation pour voir les options actuelles.",
  },
  quote_changed: {
    title: "Prix modifié",
    message:
      "Le prix ou la durée a changé entre-temps. Vérifie le nouveau montant avant de valider.",
  },
  booking_unavailable: {
    title: "Réservation indisponible",
    message:
      "La réservation en ligne ne répond pas pour le moment. Réessaie dans quelques minutes.",
  },
  stale_business_hours: {
    title: "Modifiés entre-temps",
    message: "Tes horaires ont changé. Recharge-les avant de réessayer.",
  },
  stale_appointment: {
    title: "Modifié entre-temps",
    message: "Ce rendez-vous a changé. Recharge-le avant de réessayer.",
  },
  stale_block: {
    title: "Modifié entre-temps",
    message: "Cette période a changé. Recharge-la avant de réessayer.",
  },
  stale_payment: {
    title: "Déjà noté",
    message:
      "Ce paiement a été noté ailleurs, ou son montant a changé. La liste est à jour.",
  },
  invalid_status_transition: {
    title: "Action impossible",
    message: "Ce changement de statut n’est pas possible.",
  },
  appointment_not_editable: {
    title: "Action impossible",
    message: "Seul un rendez-vous confirmé peut être modifié.",
  },
  idempotency_conflict: {
    title: "Demande déjà utilisée",
    message: "Recharge le formulaire avant de réessayer.",
  },
  ambiguous_local_time: {
    title: "Heure en double",
    message: "Cette heure existe deux fois ce jour-là. Précise laquelle.",
  },
  conflict: {
    title: "Conflit",
    message: "Cette modification entre en conflit avec des données existantes.",
  },
  in_use: {
    title: "Élément utilisé",
    message: "Cet élément est encore utilisé.",
  },
  calendar_not_configured: {
    title: "Calendrier indisponible",
    message: "La synchronisation de calendrier n’est pas encore disponible.",
  },
  calendar_not_connected: {
    title: "Aucun calendrier connecté",
    message: "Connecte d’abord ton calendrier Google.",
  },
  calendar_reauth_required: {
    title: "Connexion expirée",
    message:
      "Reconnecte ton calendrier Google pour reprendre la synchronisation.",
  },
  calendar_provider_unavailable: {
    title: "Google ne répond pas",
    message: "Réessaie dans quelques minutes.",
  },
  calendar_not_found: {
    title: "Calendrier introuvable",
    message: "Ce calendrier n’existe plus. Actualise la liste.",
  },
  calendar_not_selectable: {
    title: "Calendrier non utilisable",
    message:
      "Ce calendrier ne partage que tes disponibilités : il ne peut pas bloquer tes créneaux.",
  },
  calendar_disconnect_in_progress: {
    title: "Déconnexion en cours",
    message:
      "La déconnexion précédente se termine. Réessaie dans deux minutes.",
  },
  calendar_scope_missing: {
    title: "Accès non accordé",
    message: "Reconnecte-toi en autorisant l’accès à tes calendriers.",
  },
  calendar_write_authorization_required: {
    title: "Autorisation nécessaire",
    message:
      "Autorise Higani à écrire dans Google Agenda pour y copier tes rendez-vous.",
  },
  calendar_account_mismatch: {
    title: "Autre compte Google",
    message: "Autorise l’accès avec le compte Google déjà connecté à Higani.",
  },
  oauth_state_invalid: {
    title: "Connexion expirée",
    message: "Cette demande de connexion n’est plus valable. Recommence.",
  },
  stale_loyalty_program: {
    title: "Programme modifié entre-temps",
    message:
      "Le programme de fidélité a changé depuis ton affichage. Recharge-le avant de réessayer.",
  },
  loyalty_program_inactive: {
    title: "Programme inactif",
    message: "Active ton programme de fidélité pour utiliser les récompenses.",
  },
  reward_not_found: {
    title: "Récompense introuvable",
    message: "Cette récompense n’existe plus. Recharge la page.",
  },
  reward_unavailable: {
    title: "Récompense indisponible",
    message:
      "Cette récompense est désactivée ou sa prestation n’existe plus. Vérifie-la avant de réessayer.",
  },
  stale_reward: {
    title: "Récompense modifiée entre-temps",
    message:
      "Cette récompense a changé depuis ton affichage. Recharge-la avant de réessayer.",
  },
  insufficient_points: {
    title: "Solde insuffisant",
    message: "Le solde ne suffit pas pour cette opération.",
  },
  redemption_not_found: {
    title: "Récompense introuvable",
    message: "Cette récompense attribuée est introuvable. Recharge la page.",
  },
  invalid_redemption_transition: {
    title: "Action impossible",
    message: "Cette récompense a déjà été utilisée ou annulée.",
  },
  loyalty_entry_not_found: {
    title: "Mouvement introuvable",
    message: "Ce mouvement de points est introuvable. Recharge la page.",
  },
  loyalty_entry_not_reversible: {
    title: "Action impossible",
    message:
      "Seul un ajustement manuel s’annule ici. Pour un rendez-vous, rouvre-le ; pour une récompense, annule-la.",
  },
  client_hub_unauthenticated: {
    title: "Session expirée",
    message: "Reconnecte-toi avec un nouveau code.",
  },
  client_hub_code_invalid: {
    title: "Code non valable",
    message: "Vérifie le code ou demandes-en un nouveau.",
  },
  client_hub_unavailable: {
    title: "Espace client indisponible",
    message: "Réessaie dans quelques minutes.",
  },
  client_hub_not_found: {
    title: "Introuvable",
    message: "Cet élément n’est pas disponible dans l’espace client.",
  },
  client_hub_email_required: {
    title: "Email manquant",
    message:
      "Ajoute une adresse email à sa fiche avant de lui ouvrir l’espace client.",
  },
  auth_unavailable: {
    title: "Connexion momentanément indisponible",
    message:
      "On ne peut pas vérifier ta connexion pour le moment. Ta session reste ouverte : réessaie dans un instant.",
  },
  context_changed: {
    title: "Session changée",
    message:
      "Ce navigateur est passé sur un autre compte ou une autre activité. Recharge la page.",
  },
  atelier_access_expired: {
    title: "Projet indisponible",
    message: "Ce projet Atelier n’est pas accessible.",
  },
  atelier_quote_changed: {
    title: "Devis modifié",
    message: "Le devis de ce projet a changé : relis-le.",
  },
  atelier_out_of_scope: {
    title: "Hors devis",
    message:
      "Cette demande sort du devis : un devis à part est nécessaire, rien n’est facturé sans ton accord.",
  },
  atelier_revision_limit_reached: {
    title: "Corrections épuisées",
    message: "Toutes les corrections incluses ont été utilisées.",
  },
  policy_cutoff_passed: {
    title: "Délai passé",
    message:
      "Le délai pour modifier ce rendez-vous depuis ton espace est passé.",
  },
  policy_unavailable: {
    title: "Modification impossible ici",
    message: "Ce rendez-vous se modifie avec l’établissement directement.",
  },
  waitlist_unavailable: {
    title: "Liste d’attente fermée",
    message: "Cet établissement n’a pas ouvert de liste d’attente.",
  },
  waitlist_request_not_found: {
    title: "Lien expiré",
    message: "Ce lien n’est plus valable.",
  },
  waitlist_offer_not_found: {
    title: "Offre introuvable",
    message: "Cette offre n’existe pas ou plus.",
  },
  offer_expired: { title: "Offre expirée", message: "Cette offre a expiré." },
  offer_unavailable: {
    title: "Créneau pris",
    message: "Ce créneau vient d’être réservé.",
  },
  stale_offer: {
    title: "Offre modifiée",
    message: "Cette offre a changé. Relis-la.",
  },
  version_conflict: {
    title: "Modifié entre-temps",
    message: "Ces informations ont changé. Recharge puis réessaie.",
  },
  last_owner: {
    title: "Seule propriétaire",
    message:
      "Son accès ne peut pas être retiré : il faut toujours une propriétaire.",
  },
  upcoming_appointments: {
    title: "Rendez-vous à venir",
    message:
      "Cette personne a des rendez-vous à venir. Déplace-les ou annule-les avant de la retirer de la réservation.",
  },
  permission_denied: {
    title: "Action réservée",
    message: "Ton rôle ne permet pas cette action.",
  },
  role_unavailable: {
    title: "Rôle pas encore disponible",
    message: "Pour l’instant, invite cette personne comme administratrice.",
  },
  access_exists: {
    title: "Accès déjà ouvert",
    message: "Cette personne a déjà accès au logiciel.",
  },
  team_limit_reached: {
    title: "Équipe complète",
    message: "Ton équipe a atteint le nombre maximal de profils.",
  },
  already_member: {
    title: "Compte déjà utilisé",
    message:
      "Ce compte appartient déjà à une activité. Utilise une autre adresse.",
  },
  form_expired: {
    title: "Formulaire expiré",
    message: "La date pour remplir ce formulaire est passée.",
  },
  form_revoked: {
    title: "Formulaire retiré",
    message: "Ce formulaire n’est plus demandé.",
  },
  stale_form: {
    title: "Formulaire modifié",
    message: "Ce formulaire a changé. Relis-le avant de l’envoyer.",
  },
  field_required: {
    title: "Réponse manquante",
    message: "Cette réponse est obligatoire.",
  },
  invalid_template: {
    title: "Modèle incomplet",
    message: "Vérifie les questions, les choix et leurs conditions.",
  },
  form_already_submitted: {
    title: "Déjà rempli",
    message: "Ce formulaire vient d’être rempli.",
  },
  form_already_assigned: {
    title: "Déjà demandé",
    message: "Ce formulaire est déjà demandé pour ce rendez-vous.",
  },
  form_limit_reached: {
    title: "Limite atteinte",
    message: "Tu as atteint le nombre maximal de modèles de formulaire.",
  },
  too_many_occurrences: {
    title: "Série trop longue",
    message: "Une série compte au plus 12 rendez-vous.",
  },
  export_expired: {
    title: "Export plus disponible",
    message:
      "Cet export a expiré ou a été retiré. Prépare-en un nouveau si besoin.",
  },
  export_in_progress: {
    title: "Export en préparation",
    message: "Un export est déjà en préparation. Attends qu’il soit prêt.",
  },
  calendar_conflict: {
    title: "Dates prises",
    message: "Une ou plusieurs dates ne sont plus libres. Rien n’a été créé.",
  },
  series_stale: {
    title: "Aperçu périmé",
    message: "Recalcule l’aperçu avant de confirmer. Rien n’a été créé.",
  },
  closure_stale: {
    title: "L’agenda a changé",
    message:
      "Un rendez-vous a été pris ou modifié entre-temps. Vérifie la liste à jour : rien n’a été fait.",
  },
  closure_conflict: {
    title: "Horaire déjà pris",
    message:
      "Le nouvel horaire d’un rendez-vous n’est pas libre. Choisis-en un autre : rien n’a été fait.",
  },
  too_many_appointments: {
    title: "Trop de rendez-vous",
    message:
      "Plus de 100 rendez-vous sur ces dates. Ferme une période plus courte.",
  },
  invitation_password_required: {
    title: "Mot de passe à choisir",
    message: "Choisis ton mot de passe pour rejoindre l’équipe.",
  },
  invitation_email_unavailable: {
    title: "Invitation non envoyée",
    message: "L’e-mail d’invitation n’a pas pu partir. Réessaie plus tard.",
  },
  report_unavailable: {
    title: "Signalement non envoyé",
    message:
      "Ton signalement n’a pas pu partir. Réessaie dans quelques minutes.",
  },
  consent_text_conflict: {
    title: "Version déjà prise",
    message: "Cette version de texte existe déjà avec un autre contenu.",
  },
  consent_text_not_draft: {
    title: "Texte non activable",
    message: "Seul un texte en brouillon peut être activé.",
  },
  consent_text_changed: {
    title: "Texte modifié",
    message: "Le texte a changé depuis sa relecture : relis-le.",
  },
  consent_link_invalid: {
    title: "Lien non valide",
    message: "Ce lien de confirmation n’est pas valide ou a expiré.",
  },
  consent_direct_only: {
    title: "Accord de la personne requis",
    message:
      "Seule la personne concernée peut donner son accord, par exemple en réservant. Tu peux enregistrer un retrait.",
  },
  unsubscribe_link_invalid: {
    title: "Lien non valide",
    message: "Ce lien de désinscription n’est pas valide.",
  },
  unsubscribe_undo_unavailable: {
    title: "Annulation impossible",
    message: "Ce changement ne peut plus être annulé depuis ce lien.",
  },
  estimate_stale: {
    title: "Estimation dépassée",
    message: "Rien n’a été planifié. Relance l’estimation.",
  },
  quota_exceeded: {
    title: "Budget dépassé",
    message: "Ce plafond dépasse le budget restant du mois.",
  },
  campaign_not_found: {
    title: "Campagne introuvable",
    message: "Cette campagne n’existe pas ou plus.",
  },
  campaign_closed: {
    title: "Campagne terminée",
    message: "Cette campagne ne peut plus changer d’état.",
  },
  referral_unavailable: {
    title: "Parrainage indisponible",
    message: "Cet établissement ne propose pas de parrainage.",
  },
  coupon_refused: {
    title: "Code refusé",
    message: "Ce code ne peut pas être utilisé pour cette réservation.",
  },
  promotion_exhausted: {
    title: "Offre épuisée",
    message:
      "Cette offre n’est plus disponible. Le nouveau total est à confirmer.",
  },
  coupon_code_taken: {
    title: "Code déjà pris",
    message: "Ce code existe déjà dans ton établissement.",
  },
  promotion_not_found: {
    title: "Promotion introuvable",
    message: "Cette promotion n’existe pas ou plus.",
  },
  quote_expired: {
    title: "Devis expiré",
    message: "Ce devis a expiré : demandes-en un nouveau.",
  },
  billing_state_changed: {
    title: "Abonnement modifié",
    message: "Ton abonnement a changé entre-temps. Recharge puis réessaie.",
  },
  billing_unavailable: {
    title: "Facturation indisponible",
    message: "La facturation n’est pas encore disponible en ligne.",
  },
  promo_unavailable: {
    title: "Code refusé",
    message: "Ce code promotionnel ne peut pas être utilisé.",
  },
  domain_taken: {
    title: "Domaine déjà pris",
    message: "Ce nom de domaine est déjà relié à un autre site.",
  },
  proof_expired: {
    title: "Vérification expirée",
    message: "Une nouvelle valeur est à publier dans ton DNS.",
  },
  domain_generation_changed: {
    title: "Vérification relancée",
    message: "Une nouvelle vérification a été lancée ailleurs. Recharge.",
  },
  domain_unavailable: {
    title: "Domaine indisponible",
    message: "Le domaine personnalisé n’est pas disponible pour le moment.",
  },
};

export function describeError(error: Pick<UiError, "code">) {
  return errorCopy[error.code] ?? errorCopy.internal;
}
