export const RETENTION_DELAYS = [
  { value: 21, label: "3 semaines" },
  { value: 42, label: "6 semaines" },
  { value: 90, label: "3 mois" },
  { value: 180, label: "6 mois" },
];

export const RETENTION_MESSAGE =
  "Bonjour, cela fait un moment depuis votre dernier rendez-vous. Si vous souhaitez en reprendre un, mes prochains créneaux sont en ligne.";

/**
 * Extracts the secret waitlist token strictly from the URL hash (`#t=<token>`),
 * matching `docs/WAITLIST_CONTRACT.md` so the token never leaves the browser via
 * server logs or Referer headers.
 */
export function extractHashToken(hash: string): string | null {
  const cleaned = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!cleaned) return null;
  const params = new URLSearchParams(cleaned);
  const token = params.get("t")?.trim() ?? "";
  return token.length >= 16 ? token : null;
}
