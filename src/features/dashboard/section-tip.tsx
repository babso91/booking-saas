"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useSyncExternalStore } from "react";

import { useClientWords } from "@/features/experience/studio/wording";
import type { DashboardSection } from "./sections";

// One short explanation per room, the first time she opens it. Skippable
// one by one or all at once.
// shortcut: remembered on this device only, move to her account if she
// complains about seeing them again on another phone.

const KEY = "higani:tips";
type Seen = { seen: DashboardSection[]; off: boolean };

export function readSeen(raw: string | null): Seen {
  try {
    const value = JSON.parse(raw ?? "") as Partial<Seen>;
    return {
      seen: Array.isArray(value.seen) ? value.seen : [],
      off: value.off === true,
    };
  } catch {
    return { seen: [], off: false };
  }
}

export function shouldShow(raw: string | null, section: DashboardSection) {
  const { seen, off } = readSeen(raw);
  return section in tipCopy && !off && !seen.includes(section);
}

// Nothing on the server render: the tip appears once her device has spoken.
const OFF = JSON.stringify({ seen: [], off: true });
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function snapshot() {
  // shortcut: hidden from automated browsers so it never covers what the
  // end-to-end journeys tap; its own behaviour is unit-tested.
  if (navigator.webdriver) return OFF;
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return OFF;
  }
}
function save(next: Seen) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private mode: the tip simply closes for this visit.
  }
  listeners.forEach((listener) => listener());
}

type Copy = { title: string; text: (clients: string) => string };

const tipCopy: Partial<Record<DashboardSection, Copy>> = {
  today: {
    title: "Aujourd’hui",
    text: () =>
      "Ta journée en bref : ton prochain rendez-vous, puis tous ceux du jour.",
  },
  agenda: {
    title: "Ton agenda",
    text: () =>
      "Tous tes rendez-vous, au jour, à la semaine ou au mois. Ajoute un rendez-vous, ou bloque un créneau quand tu n’es pas disponible.",
  },
  requests: {
    title: "Tes demandes",
    text: () =>
      "Les prestations que tu veux valider toi-même arrivent ici. Tu as 24 h au plus pour dire oui ou non, le créneau est gardé pendant ce temps.",
  },
  clients: {
    title: "Ta clientèle",
    text: (clients) =>
      `Retrouve tes ${clients}, leurs rendez-vous et tes notes.`,
  },
  services: {
    title: "Tes prestations",
    text: (clients) =>
      `Ce que tu proposes, avec la durée et le prix. Tes ${clients} réservent à partir de cette liste.`,
  },
  money: {
    title: "Ton argent",
    text: () =>
      "Ce que tu as vraiment reçu. Quand un rendez-vous est terminé, tu dis comment il a été payé, et la somme rejoint ton total.",
  },
  payments: {
    title: "Paiement en ligne",
    // Also read while the payment is only announced: promises nothing for today.
    text: () =>
      "Un acompte, une carte laissée en réservant, ou rien : c’est toi qui choisis, prestation par prestation. L’argent va directement chez toi.",
  },
  offers: {
    title: "Offres et codes",
    text: (clients) =>
      `Baisse un prix pour un temps, ou donne un code. Tes ${clients} voient la remise avant de confirmer.`,
  },
  forms: {
    title: "Questionnaires",
    text: (clients) =>
      `Pose tes questions avant le rendez-vous. Tes ${clients} répondent en ligne, tu lis tout au même endroit.`,
  },
  emails: {
    title: "Tes e-mails",
    text: (clients) =>
      `Ce que reçoivent tes ${clients} à chaque rendez-vous, à ton nom. Mets-y ton logo, tes couleurs et tes mots.`,
  },
  loyalty: {
    title: "Fidélité",
    text: (clients) =>
      `Tes ${clients} gagnent des points selon tes règles, et tu choisis les récompenses.`,
  },
  hours: {
    title: "Tes horaires",
    text: () =>
      "Tes jours et tes heures d’ouverture. Seuls ces créneaux sont proposés à la réservation.",
  },
  calendar: {
    title: "Google Calendar",
    text: () =>
      "Relie ton agenda Google : tes rendez-vous y apparaissent, et tes événements Google bloquent les créneaux.",
  },
  appearance: {
    title: "Apparence",
    text: (clients) =>
      `Le style de ton espace pro. Il ne change que pour toi : tes ${clients} voient ton site.`,
  },
};

export function SectionTip({ section }: { section: DashboardSection }) {
  const raw = useSyncExternalStore(subscribe, snapshot, () => OFF);
  const reduced = useReducedMotion();
  const { clients } = useClientWords();
  const copy = tipCopy[section];
  const open = shouldShow(raw, section) && copy;

  const close = (all: boolean) => {
    const state = readSeen(snapshot());
    save({ seen: [...state.seen, section], off: state.off || all });
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          data-section-tip=""
          key={section}
          aria-labelledby="section-tip-title"
          initial={{
            opacity: 0,
            y: reduced ? 0 : 18,
            scale: reduced ? 1 : 0.97,
          }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{
            opacity: 0,
            y: reduced ? 0 : 10,
            transition: { duration: 0.16 },
          }}
          transition={{
            type: "spring",
            duration: 0.45,
            bounce: 0.12,
            delay: 0.35,
          }}
          className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+6.5rem)] z-40 mx-auto max-w-[400px] origin-bottom rounded-[22px] bg-[#141414] p-4 text-white shadow-[0_18px_50px_-12px_rgba(0,0,0,0.45)] lg:inset-x-auto lg:right-6 lg:bottom-6"
        >
          <p className="text-[12px] font-semibold tracking-[0.14em] text-white/55 uppercase">
            Astuce
          </p>
          <h2 id="section-tip-title" className="mt-1 text-[17px] font-semibold">
            {copy.title}
          </h2>
          <p className="mt-1 text-[15px] leading-relaxed text-white/80">
            {copy.text(clients)}
          </p>
          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => close(true)}
              className="h-11 rounded-full px-2 text-[14px] text-white/60 transition-colors hover:text-white"
            >
              Ne plus afficher
            </button>
            <button
              type="button"
              onClick={() => close(false)}
              className="h-11 rounded-full bg-white px-5 text-[15px] font-semibold text-[#141414] transition-transform active:scale-[0.97]"
            >
              Compris
            </button>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
