export type QuoteDepositMode = "none" | "deposit" | "arrhes";

export type QuoteStatus = "sent" | "accepted" | "revoked" | "expired";

/** Upper bound on subtotal/totals in cents (1 000 000 € TTC), matching the SQL bigint cap. */
export const MAX_QUOTE_SUBTOTAL_CENTS = 100_000_000;

/** Upper bound on lines per quote, matching the SQL and Zod schema limit. */
export const MAX_QUOTE_LINES = 30;

/** Upper bound on total duration in minutes (30 lines × 50 qty × 1 440 min). */
export const MAX_QUOTE_DURATION_MINUTES = 2_160_000;

export type CatalogServiceOption = {
  id: string;
  name: string;
  priceCents: number;
  durationMinutes: number;
};

export type QuoteLineItem = {
  id: string;
  serviceId?: string;
  label: string;
  /** Number of people, pets, vehicles or sessions for this line (1–50). */
  quantity: number;
  unitPriceCents: number;
  unitDurationMinutes: number;
  note?: string;
};

export type GroupQuoteDto = {
  id: string;
  businessName: string;
  businessSlug: string;
  status: QuoteStatus;
  issuedAt: string;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  draft: GroupQuoteDraft;
  totals: Omit<GroupQuoteTotals, "totalPeopleOrUnits">;
};

export type GroupQuoteDraft = {
  title: string;
  clientId?: string;
  clientName: string;
  eventDate: string;
  locationNote: string;
  lines: QuoteLineItem[];
  discountPercent: number;
  depositMode: QuoteDepositMode;
  depositPercent: number;
  validDays: number;
  currency: string;
  notes: string;
};

export type GroupQuoteTotals = {
  totalPeopleOrUnits: number;
  totalDurationMinutes: number;
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  depositCents: number;
  remainingCents: number;
};

export type CraftQuotePreset = {
  id: string;
  craft: string;
  label: string;
  draft: Omit<GroupQuoteDraft, "clientName" | "eventDate">;
};

export const CRAFT_QUOTE_PRESETS: CraftQuotePreset[] = [
  {
    id: "wedding-makeup",
    craft: "Maquillage / Coiffure",
    label: "Mariage · Mariée + 3 invitées",
    draft: {
      title: "Forfait Mariage — Mariée & cortège",
      locationNote: "Déplacement sur le lieu des préparatifs",
      lines: [
        {
          id: "l1",
          label: "Essai maquillage mariée (en amont)",
          quantity: 1,
          unitPriceCents: 9000,
          unitDurationMinutes: 75,
        },
        {
          id: "l2",
          label: "Maquillage jour J — Mariée",
          quantity: 1,
          unitPriceCents: 16000,
          unitDurationMinutes: 90,
        },
        {
          id: "l3",
          label: "Maquillage invitée / témoin",
          quantity: 3,
          unitPriceCents: 6500,
          unitDurationMinutes: 45,
        },
      ],
      discountPercent: 0,
      depositMode: "arrhes",
      depositPercent: 30,
      validDays: 14,
      currency: "EUR",
      notes: "Faux-cils inclus. Déplacement offert jusqu’à 20 km.",
    },
  },
  {
    id: "nails-combo",
    craft: "Onglerie / Regard",
    label: "Combiné · Dépose + Pose + Nail art",
    draft: {
      title: "Soin complet mains & Nail art sur-mesure",
      locationNote: "En institut",
      lines: [
        {
          id: "l1",
          label: "Dépose douce",
          quantity: 1,
          unitPriceCents: 1500,
          unitDurationMinutes: 20,
        },
        {
          id: "l2",
          label: "Pose gel rallongement",
          quantity: 1,
          unitPriceCents: 6200,
          unitDurationMinutes: 75,
        },
        {
          id: "l3",
          label: "Nail art détaillé (par ongle)",
          quantity: 4,
          unitPriceCents: 400,
          unitDurationMinutes: 5,
        },
      ],
      discountPercent: 0,
      depositMode: "deposit",
      depositPercent: 30,
      validDays: 7,
      currency: "EUR",
      notes: "Merci d’arriver les mains propres sans crème.",
    },
  },
  {
    id: "grooming-multi",
    craft: "Toilettage mobile",
    label: "Foyer · 2 chiens même passage",
    draft: {
      title: "Toilettage duo à domicile",
      locationNote: "À domicile (véhicule équipé)",
      lines: [
        {
          id: "l1",
          label: "Toilettage complet chien moyen (bain + coupe)",
          quantity: 1,
          unitPriceCents: 6800,
          unitDurationMinutes: 75,
        },
        {
          id: "l2",
          label: "Bain & brossage 2e chien",
          quantity: 1,
          unitPriceCents: 4500,
          unitDurationMinutes: 45,
        },
      ],
      discountPercent: 10,
      depositMode: "deposit",
      depositPercent: 25,
      validDays: 10,
      currency: "EUR",
      notes: "Remise duo 10 % appliquée pour un seul déplacement.",
    },
  },
  {
    id: "tattoo-project",
    craft: "Tatouage",
    label: "Grosse pièce · 2 séances",
    draft: {
      title: "Projet tatouage sur-mesure (2 séances)",
      locationNote: "En studio privé",
      lines: [
        {
          id: "l1",
          label: "Création du dessin & préparation",
          quantity: 1,
          unitPriceCents: 8000,
          unitDurationMinutes: 30,
        },
        {
          id: "l2",
          label: "Séance tatouage demi-journée (3 h)",
          quantity: 2,
          unitPriceCents: 28000,
          unitDurationMinutes: 180,
        },
      ],
      discountPercent: 0,
      depositMode: "arrhes",
      depositPercent: 25,
      validDays: 14,
      currency: "EUR",
      notes: "Retouche incluse sous 60 jours si besoin.",
    },
  },
  {
    id: "detailing-pack",
    craft: "Detailing auto",
    label: "Intérieur + Polissage + Céramique",
    draft: {
      title: "Rénovation complète véhicule SUV",
      locationNote: "À domicile (accès prise 220V + point d’eau)",
      lines: [
        {
          id: "l1",
          label: "Lavage décontamination + intérieur complet",
          quantity: 1,
          unitPriceCents: 18000,
          unitDurationMinutes: 150,
        },
        {
          id: "l2",
          label: "Polissage 1 passe + protection céramique 1 an",
          quantity: 1,
          unitPriceCents: 29000,
          unitDurationMinutes: 210,
        },
      ],
      discountPercent: 5,
      depositMode: "deposit",
      depositPercent: 30,
      validDays: 14,
      currency: "EUR",
      notes: "Report offert sans frais en cas de pluie si extérieur.",
    },
  },
  {
    id: "field-intervention",
    craft: "Terrain / Dépannage",
    label: "Entretien + Remplacement pièces",
    draft: {
      title: "Intervention technique & entretien complet",
      locationNote: "Intervention sur site",
      lines: [
        {
          id: "l1",
          label: "Déplacement & diagnostic complet",
          quantity: 1,
          unitPriceCents: 6500,
          unitDurationMinutes: 45,
        },
        {
          id: "l2",
          label: "Main-d’œuvre entretien / pose",
          quantity: 2,
          unitPriceCents: 7000,
          unitDurationMinutes: 60,
        },
      ],
      discountPercent: 0,
      depositMode: "deposit",
      depositPercent: 30,
      validDays: 30,
      currency: "EUR",
      notes: "Garantie pièces et main-d’œuvre 1 an.",
    },
  },
];

export function computeGroupQuoteTotals(
  draft: Pick<
    GroupQuoteDraft,
    "lines" | "discountPercent" | "depositMode" | "depositPercent"
  >,
): GroupQuoteTotals {
  let totalPeopleOrUnits = 0;
  let totalDurationMinutes = 0;
  let subtotalCents = 0;

  for (const line of draft.lines) {
    const qty = Math.max(0, Math.min(50, Math.floor(line.quantity || 0)));
    const price = Math.max(0, Math.round(line.unitPriceCents || 0));
    const minutes = Math.max(0, Math.round(line.unitDurationMinutes || 0));
    totalPeopleOrUnits += qty;
    totalDurationMinutes += qty * minutes;
    subtotalCents += qty * price;
  }

  const clampedDiscount = Math.max(0, Math.min(90, draft.discountPercent || 0));
  const discountCents = Math.floor((subtotalCents * clampedDiscount) / 100);
  const totalCents = Math.max(0, subtotalCents - discountCents);

  const clampedDeposit =
    draft.depositMode === "none"
      ? 0
      : Math.max(5, Math.min(100, Math.round(draft.depositPercent || 0)));
  const depositCents =
    draft.depositMode === "none"
      ? 0
      : Math.floor((totalCents * clampedDeposit) / 100);

  return {
    totalPeopleOrUnits,
    totalDurationMinutes,
    subtotalCents,
    discountCents,
    totalCents,
    depositCents,
    remainingCents: Math.max(0, totalCents - depositCents),
  };
}

export function formatQuoteEuros(cents: number, currency = "EUR"): string {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

export function formatQuoteDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${String(m).padStart(2, "0")}`;
}

export function depositLegalSummary(
  mode: QuoteDepositMode,
  depositCents: number,
  currency = "EUR",
): string {
  if (mode === "none" || depositCents <= 0) {
    return "Aucun règlement immédiat requis à la validation du devis.";
  }
  const amount = formatQuoteEuros(depositCents, currency);
  if (mode === "arrhes") {
    return `Arrhes de ${amount} (art. L214-1 du Code de la consommation) : en cas de désistement du client, les arrhes restent acquises ; en cas d’annulation par le prestataire, elles sont restituées au double.`;
  }
  return `Acompte de ${amount} : engage fermement les deux parties sur la prestation convenue.`;
}

export function createLineFromCatalogService(
  service: CatalogServiceOption,
  index: number,
): QuoteLineItem {
  return {
    id: `svc-${index}-${service.id.slice(0, 8)}`,
    serviceId: service.id,
    label: service.name,
    quantity: 1,
    unitPriceCents: service.priceCents,
    unitDurationMinutes: service.durationMinutes,
  };
}

export function buildQuoteShareMessage(params: {
  businessName: string;
  draft: GroupQuoteDraft;
  totals: GroupQuoteTotals;
  quoteUrl: string;
}): string {
  const { businessName, draft, totals, quoteUrl } = params;
  const greeting = draft.clientName.trim()
    ? `Bonjour ${draft.clientName.trim()},`
    : "Bonjour,";
  const depositPart =
    totals.depositCents > 0
      ? ` (${draft.depositMode === "arrhes" ? "arrhes" : "acompte"} : ${formatQuoteEuros(totals.depositCents, draft.currency)})`
      : "";
  return [
    greeting,
    `Voici votre devis « ${draft.title} » chez ${businessName} :`,
    `• ${draft.lines.length} ligne(s) · Durée estimée : ${formatQuoteDuration(totals.totalDurationMinutes)}`,
    `• Total : ${formatQuoteEuros(totals.totalCents, draft.currency)}${depositPart}`,
    `Consulter et valider le devis : ${quoteUrl}`,
  ].join("\n");
}
