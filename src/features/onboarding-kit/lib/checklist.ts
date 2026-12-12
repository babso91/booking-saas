export type OnboardingSnapshot = {
  activeServicesCount: number;
  weeklyHoursCount: number;
  clientsCount: number;
  sitePublished: boolean;
  calendarConnected: boolean;
};

export type OnboardingStepItem = {
  id: "services" | "hours" | "site" | "calendar" | "clients";
  title: string;
  description: string;
  estimatedMinutes: number;
  done: boolean;
  href: string;
  ctaLabel: string;
};

export function buildOnboardingChecklist(
  snapshot: OnboardingSnapshot,
): {
  steps: OnboardingStepItem[];
  completedCount: number;
  totalCount: number;
  percent: number;
  remainingMinutes: number;
} {
  const steps: OnboardingStepItem[] = [
    {
      id: "services",
      title: "Ajouter vos prestations principales",
      description:
        "Créez au moins une prestation avec sa durée et son tarif pour ouvrir la réservation.",
      estimatedMinutes: 3,
      done: snapshot.activeServicesCount > 0,
      href: "/app/services",
      ctaLabel: "Configurer mes prestations",
    },
    {
      id: "hours",
      title: "Définir vos horaires d’ouverture",
      description:
        "Indiquez vos jours et plages disponibles (modifiables à tout moment).",
      estimatedMinutes: 2,
      done: snapshot.weeklyHoursCount > 0,
      href: "/app/settings/hours",
      ctaLabel: "Régler mes horaires",
    },
    {
      id: "site",
      title: "Publier votre page de réservation",
      description:
        "Choisissez votre ambiance visuelle et activez votre lien à votre nom.",
      estimatedMinutes: 2,
      done: snapshot.sitePublished,
      href: "/app/site",
      ctaLabel: "Personnaliser ma page",
    },
    {
      id: "calendar",
      title: "Synchroniser votre Google Agenda",
      description:
        "Vos rendez-vous personnels bloquent automatiquement les créneaux libres.",
      estimatedMinutes: 1,
      done: snapshot.calendarConnected,
      href: "/app/settings/calendar",
      ctaLabel: "Connecter Google Agenda",
    },
    {
      id: "clients",
      title: "Importer votre fichier clients (facultatif)",
      description:
        "Importez votre export CSV Planity, Fresha ou Excel sans perte ni doublon.",
      estimatedMinutes: 2,
      done: snapshot.clientsCount > 0,
      href: "/app/clients",
      ctaLabel: "Ouvrir mes fiches clients",
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  const totalCount = steps.length;
  const percent = Math.round((completedCount / totalCount) * 100);
  const remainingMinutes = steps
    .filter((s) => !s.done)
    .reduce((acc, s) => acc + s.estimatedMinutes, 0);

  return {
    steps,
    completedCount,
    totalCount,
    percent,
    remainingMinutes,
  };
}

export type ShareTemplate = {
  id: "bio" | "google" | "whatsapp" | "dm_reply";
  title: string;
  channel: string;
  body: string;
};

export function buildShareTemplates(params: {
  businessName: string;
  bookingUrl: string;
}): ShareTemplate[] {
  const name = params.businessName.trim() || "Mon établissement";
  const url = params.bookingUrl.trim();

  return [
    {
      id: "bio",
      title: "Bio Instagram / TikTok",
      channel: "Réseaux sociaux",
      body: `Prenez rendez-vous en 2 min (sans compte à créer) 👇\n${url}`,
    },
    {
      id: "whatsapp",
      title: "Annonce à vos clients habituels",
      channel: "WhatsApp / SMS",
      body: `Bonjour ! Bonne nouvelle : vous pouvez désormais réserver vos rendez-vous chez ${name} directement en ligne, 24h/24 et sans créer de compte : ${url}`,
    },
    {
      id: "dm_reply",
      title: "Réponse rapide aux messages tardifs",
      channel: "DM Instagram / Messenger",
      body: `Merci pour votre message ! Voici le lien direct vers mes créneaux disponibles en temps réel (réservation en 2 min, sans compte) : ${url}`,
    },
    {
      id: "google",
      title: "Description fiche Google Maps",
      channel: "Google Business Profile",
      body: `${name} — Réservation directe en ligne, sans compte et sans intermédiaire : ${url}`,
    },
  ];
}
