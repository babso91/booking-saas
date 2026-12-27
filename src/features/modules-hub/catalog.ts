export type CraftPresetId =
  "all" | "beauty" | "hair" | "wellness" | "creative" | "field";

export type ModuleCategory =
  "anti_noshow" | "organization" | "growth" | "migration";

export type ModulePlanBadge = "Inclus" | "Core & Signature" | "Signature";

export type HiganiModuleItem = {
  id: string;
  title: string;
  summary: string;
  href: string;
  category: ModuleCategory;
  planBadge: ModulePlanBadge;
  recommendedFor: Exclude<CraftPresetId, "all">[];
};

export const CRAFT_PRESETS: Array<{
  id: CraftPresetId;
  label: string;
  hint: string;
}> = [
  {
    id: "all",
    label: "Tous les modules",
    hint: "Vue complète de votre boîte à outils Higani",
  },
  {
    id: "beauty",
    label: "Beauté & Ongles",
    hint: "Anti-lapin, SMS, photos prestations, cartes cadeaux",
  },
  {
    id: "hair",
    label: "Coiffure",
    hint: "Temps de pose, acomptes, photos, SMS & carnets",
  },
  {
    id: "wellness",
    label: "Bien-être & Massage",
    hint: "Carnets de cures, cartes cadeaux, avis Google, iCal",
  },
  {
    id: "creative",
    label: "Studio créatif & Tatouage",
    hint: "Validation manuelle, upload photos projet & arrhes",
  },
  {
    id: "field",
    label: "Domicile & Terrain",
    hint: "Tournées par secteur, BAN 0 €, En route 1-tap, factures",
  },
];

export const MODULE_CATEGORY_LABELS: Record<ModuleCategory, string> = {
  anti_noshow: "Anti-lapin & Paiements",
  organization: "Terrain & Organisation",
  growth: "Fidélisation & Acquisition",
  migration: "Démarrage & Outils",
};

export const HIGANI_MODULES: HiganiModuleItem[] = [
  {
    id: "client-payments",
    title: "Acomptes, arrhes & empreinte CB",
    summary:
      "Sécurisez vos créneaux via Stripe Connect : empreinte bancaire 0 € anti no-show, acompte ou arrhes.",
    href: "/app/settings/payments",
    category: "anti_noshow",
    planBadge: "Core & Signature",
    recommendedFor: ["beauty", "hair", "creative", "field"],
  },
  {
    id: "sms-reminders",
    title: "Rappels SMS & calendrier .ics",
    summary:
      "50 SMS/mois inclus en Core, 150 en Signature avec nom d’expéditeur personnalisé + pièce jointe .ics.",
    href: "/app/settings/sms",
    category: "anti_noshow",
    planBadge: "Core & Signature",
    recommendedFor: ["beauty", "hair", "wellness", "creative", "field"],
  },
  {
    id: "field-travel",
    title: "Mode Domicile & Terrain",
    summary:
      "Secteurs par jour (tournées), adresse vérifiée BAN 0 €, fenêtre d’arrivée et actions 1-tap En route / GPS.",
    href: "/app/settings/travel",
    category: "organization",
    planBadge: "Inclus",
    recommendedFor: ["field", "hair", "wellness"],
  },
  {
    id: "manual-approval",
    title: "Validation manuelle & photos projet",
    summary:
      "Recevez les demandes avec 0 à 4 photos privées et brief avant d’accepter et de bloquer votre agenda.",
    href: "/app/requests",
    category: "organization",
    planBadge: "Inclus",
    recommendedFor: ["creative", "hair", "field"],
  },
  {
    id: "packages-processing",
    title: "Carnets de séances & temps de pose",
    summary:
      "Suivez vos forfaits 5/10 séances avec décompte automatique et libérez le temps de pose sur votre agenda.",
    href: "/app/packages",
    category: "organization",
    planBadge: "Core & Signature",
    recommendedFor: ["hair", "wellness", "field"],
  },
  {
    id: "service-photos",
    title: "Photos par prestation",
    summary:
      "Ajoutez jusqu’à 3 visuels par prestation pour valoriser votre travail directement sur votre mini-site.",
    href: "/app/services/photos",
    category: "growth",
    planBadge: "Inclus",
    recommendedFor: ["beauty", "hair", "creative"],
  },
  {
    id: "gift-reviews",
    title: "Cartes cadeaux & avis Google J+1",
    summary:
      "Émettez des codes cadeaux traçables HIG-XXXX-XXXX et relancez automatiquement vos clients satisfaits sur Google.",
    href: "/app/growth",
    category: "growth",
    planBadge: "Core & Signature",
    recommendedFor: ["beauty", "wellness", "creative"],
  },
  {
    id: "client-receipts",
    title: "Factures clients PDF (facultatif)",
    summary:
      "Activez à la carte la génération automatique de factures et reçus PDF propres après chaque prestation.",
    href: "/app/clients/factures",
    category: "organization",
    planBadge: "Inclus",
    recommendedFor: ["field", "wellness", "creative"],
  },
  {
    id: "ical-feed",
    title: "Apple Calendrier & Outlook (iCal)",
    summary:
      "Lien privé webcal:// révocable en 1 clic pour retrouver vos rendez-vous Higani sur iPhone, Mac ou Outlook.",
    href: "/app/settings/ical",
    category: "organization",
    planBadge: "Inclus",
    recommendedFor: ["beauty", "hair", "wellness", "creative", "field"],
  },
  {
    id: "crm-import",
    title: "Import fichier clients (Planity / Excel)",
    summary:
      "Importez votre base clients CSV en quelques secondes avec aperçu ligne par ligne et détection de doublons.",
    href: "/app/clients/import",
    category: "migration",
    planBadge: "Inclus",
    recommendedFor: ["beauty", "hair", "wellness"],
  },
  {
    id: "onboarding-kit",
    title: "Kit démarrage 10 min & messages",
    summary:
      "Checklist de lancement, 4 modèles Instagram/SMS/WhatsApp prêts à copier et carte comptoir imprimable.",
    href: "/app/onboarding-kit",
    category: "migration",
    planBadge: "Inclus",
    recommendedFor: ["beauty", "hair", "wellness", "creative", "field"],
  },
];

/**
 * Returns modules filtered by category and ordered with recommended modules
 * for the selected craft preset first.
 */
export function selectModulesForCraft(
  preset: CraftPresetId,
  category: ModuleCategory | "all" = "all",
): Array<HiganiModuleItem & { recommended: boolean }> {
  const base =
    category === "all"
      ? HIGANI_MODULES
      : HIGANI_MODULES.filter((m) => m.category === category);

  return base
    .map((item) => ({
      ...item,
      recommended:
        preset === "all" ? false : item.recommendedFor.includes(preset),
    }))
    .sort((a, b) => Number(b.recommended) - Number(a.recommended));
}
