/**
 * Generates an RFC 4122 v4 UUID using CSPRNG (`crypto.randomUUID` with
 * `crypto.getRandomValues` fallback). Never falls back to a fixed UUID.
 */
export function createIdempotencyKey(): string {
  if (typeof crypto !== "undefined") {
    if (typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    if (typeof crypto.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6]! & 0x0f) | 0x40;
      bytes[8] = (bytes[8]! & 0x3f) | 0x80;
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
      return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10, 16).join("")}`;
    }
  }
  throw new Error("crypto_unavailable");
}

const PRO_ERROR_COPY: Record<string, string> = {
  unauthenticated: "Ta session a expiré. Reconnecte-toi pour continuer.",
  forbidden: "Tu n’as pas les droits nécessaires pour gérer ces devis.",
  permission_denied: "Tu n’as pas les droits nécessaires pour gérer ces devis.",
  service_not_found:
    "Une prestation choisie n’existe plus dans ton catalogue. Recharge la page.",
  client_not_found:
    "La fiche sélectionnée n’existe plus. Recharge la page avant de réessayer.",
  client_erased:
    "Les données de cette fiche ont été effacées : tu ne peux plus y rattacher de devis.",
  not_found: "Ce devis est introuvable. Recharge la liste pour continuer.",
  invalid_status_transition: "Un devis déjà accepté ne peut plus être retiré.",
  quota_exceeded:
    "Tu as atteint la limite de devis enregistrés sur ton espace.",
  validation_error:
    "Vérifie les informations du devis (titre, lignes et montants) avant d’enregistrer.",
  rate_limited: "Trop d’actions en peu de temps. Réessaie dans un instant.",
};

const PUBLIC_ERROR_COPY: Record<string, string> = {
  not_found: "Ce devis est introuvable ou le lien n’est plus valide.",
  quote_expired:
    "Ce devis a dépassé sa date de validité et ne peut plus être accepté.",
  invalid_status_transition:
    "Ce devis a été retiré par l’établissement et ne peut plus être accepté.",
  rate_limited:
    "Trop de tentatives récentes. Merci de réessayer dans quelques instants.",
  booking_unavailable:
    "La validation de devis est momentanément indisponible. Merci de réessayer dans un instant.",
};

/**
 * Maps a backend error code to a safe French message for the pro UI.
 * Never exposes raw server error messages.
 */
export function groupQuoteErrorMessage(code?: string): string {
  if (code && code in PRO_ERROR_COPY) {
    return PRO_ERROR_COPY[code]!;
  }
  return "Impossible d’effectuer cette opération pour le moment. Réessaie dans un instant.";
}

/**
 * Maps a backend error code to a safe French message for the public quote page.
 */
export function publicQuoteErrorMessage(code?: string): string {
  if (code && code in PUBLIC_ERROR_COPY) {
    return PUBLIC_ERROR_COPY[code]!;
  }
  return "Impossible d’enregistrer votre acceptation pour le moment. Réessayez dans un instant.";
}
