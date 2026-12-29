/**
 * Generates a cryptographically strong RFC 4122 v4 UUID for idempotent requests.
 * Never falls back to a constant all-zero UUID.
 */
export function createIdempotencyKey(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function"
  ) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
      "",
    );
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  throw new Error("Impossible de générer un identifiant de requête sécurisé.");
}

export function autofillErrorMessage(code?: string): string {
  switch (code) {
    case "estimate_stale":
      return "L’estimation a expiré (plus de 15 minutes). Recalcule-la avant de planifier.";
    case "quota_exceeded":
      return "Le budget mensuel d’envois est atteint pour ce canal.";
    case "forbidden":
    case "permission_denied":
      return "Tu n’as pas les droits nécessaires pour cette action.";
    case "invalid_input":
    case "validation_error":
      return "Vérifie le nombre de jours et le texte du message avant de réessayer.";
    case "rate_limited":
      return "Trop de tentatives en peu de temps. Patiente quelques instants.";
    case "idempotency_conflict":
      return "Cette demande a déjà été traitée avec un autre contenu. Recharge la page.";
    default:
      return "L’opération n’a pas abouti pour le moment. Réessaie dans un instant.";
  }
}

export function waitlistPublicErrorMessage(code?: string): string {
  switch (code) {
    case "offer_unavailable":
      return "Ce créneau vient tout juste d’être réservé par quelqu’un d’autre. Votre demande reste active pour le prochain désistement.";
    case "offer_expired":
      return "Le délai de 20 minutes pour cette proposition est écoulé.";
    case "stale_offer":
    case "quote_changed":
      return "Les conditions de ce créneau viennent d’évoluer. Rechargez la page pour vérifier la disponibilité.";
    case "waitlist_offer_not_found":
      return "Cette proposition de créneau est introuvable ou n’est plus active.";
    case "waitlist_request_not_found":
      return "Ce lien de confirmation est invalide ou a expiré.";
    case "network":
      return "Pas de réponse. Réessayez : votre demande ne sera pas enregistrée deux fois.";
    case "waitlist_unavailable":
      return "La liste d’attente vient d’être fermée.";
    case "service_not_found":
      return "Cette prestation n’est plus proposée en ligne.";
    case "payment_required":
      return "Cette prestation se paie maintenant en ligne : réservez-la depuis la page de l’établissement.";
    case "rate_limited":
      return "Trop de tentatives récentes. Patientez quelques instants avant de réessayer.";
    default:
      return "Impossible de finaliser cette action pour le moment. Réessayez dans un instant.";
  }
}
