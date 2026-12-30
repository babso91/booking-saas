import type { Route } from "next";

// The rooms of the professional area, shared by every style's frame: same
// rooms, same addresses, same words.

export type DashboardSection =
  | "today"
  | "agenda"
  | "requests"
  | "clients"
  | "services"
  | "money"
  | "payments"
  | "offers"
  | "loyalty"
  | "forms"
  | "emails"
  | "autofill"
  | "hours"
  | "travel"
  | "calendar"
  | "site"
  | "appearance"
  | "subscription";

export const sectionHref: Record<DashboardSection, Route> = {
  today: "/app/today",
  agenda: "/app",
  requests: "/app/requests",
  clients: "/app/clients",
  services: "/app/services",
  money: "/app/money",
  payments: "/app/settings/payments",
  offers: "/app/offers",
  loyalty: "/app/loyalty",
  forms: "/app/forms",
  emails: "/app/settings/emails",
  autofill: "/app/autofill",
  hours: "/app/settings/hours",
  travel: "/app/settings/travel",
  calendar: "/app/settings/calendar",
  site: "/app/site",
  appearance: "/app/settings/appearance",
  // A focused checkout, outside the frame: never the current room.
  subscription: "/app/abonnement",
};

/** Two letters for her monogram: initials of the business's name. */
export function initialsOf(name: string) {
  const words = name
    .normalize("NFC")
    .split(/[\s\-–—'’.]+/)
    .filter((word) => /\p{L}/u.test(word));
  const letters =
    words.length >= 2
      ? [words[0]!, words[1]!].map((word) => [...word][0])
      : [...(words[0] ?? "")].slice(0, 2);
  return letters.join("").toUpperCase() || "·";
}
