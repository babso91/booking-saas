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

const ERROR_COPY: Record<string, string> = {
  unauthenticated: "Ta session a expiré. Reconnecte-toi pour continuer.",
  forbidden: "Tu n’as pas les droits nécessaires pour modifier cette fiche.",
  permission_denied:
    "Tu n’as pas les droits nécessaires pour modifier cette fiche.",
  not_found: "Cette fiche est introuvable. Recharge la page pour continuer.",
  version_conflict:
    "Cette fiche a été modifiée entre-temps. Recharge-la avant d’enregistrer.",
  invalid_template:
    "Vérifie que le titre et toutes les questions sont bien renseignés.",
  invalid_input:
    "Certains champs de la fiche sont incomplets ou invalides. Vérifie tes réponses.",
  form_limit_reached:
    "Tu as atteint le nombre maximal de fiches autorisé sur ton espace.",
  rate_limited:
    "Trop d’actions en peu de temps. Réessaie dans quelques instants.",
  service_unavailable:
    "Le service est momentanément indisponible. Réessaie dans un instant.",
};

/**
 * Maps a backend error code to a safe French message for the pro UI.
 * Never exposes raw server error messages.
 */
export function formsErrorMessage(code?: string): string {
  if (code && code in ERROR_COPY) {
    return ERROR_COPY[code]!;
  }
  return "Une erreur est survenue pendant l’opération. Réessaie dans un instant.";
}
