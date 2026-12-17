export type RetentionPreset = {
  id: string;
  craft: string;
  label: string;
  inactiveDays: number;
  message: string;
};

export const RETENTION_PRESETS: RetentionPreset[] = [
  {
    id: "nails-3w",
    craft: "Onglerie / Regard",
    label: "Rappel remplissage (21 jours)",
    inactiveDays: 21,
    message:
      "Bonjour ! Cela fait 3 semaines depuis votre dernier passage. Si vous souhaitez planifier votre remplissage tranquillement, mes prochains créneaux sont ouverts sur mon lien de réservation.",
  },
  {
    id: "hair-6w",
    craft: "Coiffure",
    label: "Entretien coupe / couleur (42 jours)",
    inactiveDays: 42,
    message:
      "Bonjour ! Voici déjà 6 semaines depuis votre dernier rendez-vous. N’hésitez pas à réserver votre prochain passage au créneau qui vous arrange le mieux.",
  },
  {
    id: "grooming-8w",
    craft: "Toilettage",
    label: "Entretien pelage (56 jours)",
    inactiveDays: 56,
    message:
      "Bonjour ! Il est bientôt temps de chouchouter votre compagnon (8 semaines depuis notre dernier passage). Mes prochaines tournées sont ouvertes à la réservation.",
  },
  {
    id: "massage-30d",
    craft: "Massage & Bien-être",
    label: "Pause bien-être mensuelle (30 jours)",
    inactiveDays: 30,
    message:
      "Bonjour ! Un mois déjà depuis votre dernière séance. Si vous ressentez le besoin d’un nouveau moment de détente, mes prochains créneaux sont disponibles en ligne.",
  },
  {
    id: "dormant-90d",
    craft: "Tous métiers",
    label: "Clients inactifs (90 jours)",
    inactiveDays: 90,
    message:
      "Bonjour ! Cela fait quelque temps que nous ne nous sommes pas vus. Je serais ravi(e) de vous retrouver bientôt — vous pouvez choisir votre prochain créneau directement en ligne.",
  },
];

export function estimateAutofillMonthlyRoi(params: {
  recoveredSlotsPerMonth: number;
  averageTicketEuros: number;
  planPriceEuros: number;
}): {
  monthlyRevenueEuros: number;
  netGainEuros: number;
  paybackMultiplier: number;
} {
  const slots = Math.max(
    0,
    Math.min(100, Math.round(params.recoveredSlotsPerMonth)),
  );
  const ticket = Math.max(
    0,
    Math.min(2000, Math.round(params.averageTicketEuros)),
  );
  const plan = Math.max(1, Math.round(params.planPriceEuros));
  const monthlyRevenueEuros = slots * ticket;
  return {
    monthlyRevenueEuros,
    netGainEuros: monthlyRevenueEuros - plan,
    paybackMultiplier: Number((monthlyRevenueEuros / plan).toFixed(1)),
  };
}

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
