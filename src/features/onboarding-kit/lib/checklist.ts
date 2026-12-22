export type OnboardingSnapshot = {
  activeServicesCount: number | null;
  weeklyHoursCount: number | null;
  clientsCount: number | null;
  sitePublished: boolean | null;
  calendarConnected: boolean | null;
};

export type OnboardingStepStatus = "done" | "todo" | "unknown";

export type OnboardingStepItem = {
  id: "services" | "hours" | "site" | "calendar" | "clients";
  title: string;
  description: string;
  estimatedMinutes: number;
  status: OnboardingStepStatus;
  done: boolean;
  href: string;
  ctaLabel: string;
};

function countStatus(count: number | null): OnboardingStepStatus {
  if (count === null) return "unknown";
  return count > 0 ? "done" : "todo";
}

function boolStatus(flag: boolean | null): OnboardingStepStatus {
  if (flag === null) return "unknown";
  return flag ? "done" : "todo";
}

export function buildOnboardingChecklist(
  snapshot: OnboardingSnapshot,
  clientsWord = "clients",
): {
  steps: OnboardingStepItem[];
  completedCount: number;
  knownCount: number;
  unknownCount: number;
  totalCount: number;
  percent: number;
  remainingMinutes: number;
} {
  const servicesStatus = countStatus(snapshot.activeServicesCount);
  const hoursStatus = countStatus(snapshot.weeklyHoursCount);
  const siteStatus = boolStatus(snapshot.sitePublished);
  const calendarStatus = boolStatus(snapshot.calendarConnected);
  const clientsStatus = countStatus(snapshot.clientsCount);

  const steps: OnboardingStepItem[] = [
    {
      id: "services",
      title: "Ajouter tes prestations principales",
      description:
        "Crée au moins une prestation avec sa durée et son tarif pour ouvrir la réservation.",
      estimatedMinutes: 3,
      status: servicesStatus,
      done: servicesStatus === "done",
      href: "/app/services",
      ctaLabel: "Configurer mes prestations",
    },
    {
      id: "hours",
      title: "Définir tes horaires d’ouverture",
      description:
        "Indique tes jours et plages disponibles (modifiables à tout moment).",
      estimatedMinutes: 2,
      status: hoursStatus,
      done: hoursStatus === "done",
      href: "/app/settings/hours",
      ctaLabel: "Régler mes horaires",
    },
    {
      id: "site",
      title: "Publier ta page de réservation",
      description:
        "Choisis ton ambiance visuelle et active ton lien à ton nom.",
      estimatedMinutes: 2,
      status: siteStatus,
      done: siteStatus === "done",
      href: "/app/site",
      ctaLabel: "Personnaliser ma page",
    },
    {
      id: "calendar",
      title: "Synchroniser ton Google Agenda",
      description:
        "Tes rendez-vous personnels bloquent automatiquement les créneaux libres.",
      estimatedMinutes: 1,
      status: calendarStatus,
      done: calendarStatus === "done",
      href: "/app/settings/calendar",
      ctaLabel: "Connecter Google Agenda",
    },
    {
      id: "clients",
      title: `Importer ton fichier ${clientsWord} (facultatif)`,
      description:
        "Importe ton export CSV Planity, Fresha ou Excel sans perte ni doublon.",
      estimatedMinutes: 2,
      status: clientsStatus,
      done: clientsStatus === "done",
      href: "/app/clients",
      ctaLabel: `Ouvrir mes fiches ${clientsWord}`,
    },
  ];

  const completedCount = steps.filter((s) => s.status === "done").length;
  const unknownCount = steps.filter((s) => s.status === "unknown").length;
  const totalCount = steps.length;
  const knownCount = totalCount - unknownCount;
  const percent = Math.round((completedCount / totalCount) * 100);
  const remainingMinutes = steps
    .filter((s) => s.status === "todo")
    .reduce((acc, s) => acc + s.estimatedMinutes, 0);

  return {
    steps,
    completedCount,
    knownCount,
    unknownCount,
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
  clientsWord?: string;
}): ShareTemplate[] {
  const name = params.businessName.trim() || "Mon établissement";
  const url = params.bookingUrl.trim();
  const clientsWord = params.clientsWord ?? "clients";
  const habitualLabel =
    clientsWord === "clientes"
      ? "tes clientes habituelles"
      : "tes clients habituels";

  return [
    {
      id: "bio",
      title: "Bio Instagram / TikTok",
      channel: "Réseaux sociaux",
      body: `Prenez rendez-vous en 2 min (sans compte à créer) 👇\n${url}`,
    },
    {
      id: "whatsapp",
      title: `Annonce à ${habitualLabel}`,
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
