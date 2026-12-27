import type { ClientProfileDto } from "@/features/crm/types";

// How often she comes, from what the server counted: her first and last
// completed visits and how many there were. An average of the past, shown
// as such, never a promise. Days are calendar days of the business.

const DAY = 86_400_000;
const dayNumber = (date: string) => Date.parse(`${date}T12:00Z`) / DAY;

/** The business's calendar day of a server instant (never the device's). */
export const businessDay = (at: string, timezone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date(at));

export type Rhythm = {
  /** Days since her last visit (null before any). */
  since: number | null;
  /** Average days between two visits, from three visits on. */
  every: number | null;
  /** Days until her next appointment (0 today). */
  until: number | null;
  /** The day her average leads to after her last visit (YYYY-MM-DD). */
  usual: string | null;
  /** Clearly longer than usual, with nothing planned. */
  late: boolean;
};

export function rhythmOf(profile: ClientProfileDto): Rhythm {
  const { overview, nextAppointment } = profile;
  const today = dayNumber(businessDay(profile.asOf, profile.timezone));
  const day = (value: { local: string } | null | undefined) =>
    value ? dayNumber(value.local.slice(0, 10)) : null;
  const first = day(overview.firstCompletedVisitAt);
  const last = day(overview.lastCompletedVisitAt);
  const next = day(nextAppointment?.startsAt);
  const average =
    first !== null && last !== null && overview.completedCount > 2
      ? (last - first) / (overview.completedCount - 1)
      : 0;
  const every = average >= 1 ? average : null;
  const since = last === null ? null : Math.max(0, today - last);
  return {
    since,
    every,
    until: next === null ? null : Math.max(0, next - today),
    usual:
      every && last !== null
        ? new Date((last + Math.round(every)) * DAY).toISOString().slice(0, 10)
        : null,
    late: next === null && !!every && since !== null && since > every * 1.25,
  };
}

/** 3 → [3, "jour"], 35 → [5, "semaine"], 90 → [3, "mois"]. */
function rounded(days: number): [number, "jour" | "semaine" | "mois" | "an"] {
  if (days < 6) return [Math.max(1, Math.round(days)), "jour"];
  if (days < 56) return [Math.round(days / 7), "semaine"];
  if (days < 700) return [Math.round(days / 30.44), "mois"];
  return [Math.round(days / 365.25), "an"];
}
const plural = (count: number, unit: string) =>
  count > 1 && unit !== "mois" ? `${unit}s` : unit;

const span = (days: number) => {
  const [count, unit] = rounded(days);
  return `${count} ${plural(count, unit)}`;
};

/** "Toutes les 5 semaines environ" */
export function everyLabel(days: number) {
  const [count, unit] = rounded(days);
  return `${unit === "semaine" ? "Toutes" : "Tous"} les ${count > 1 ? `${count} ` : ""}${plural(2, unit)} environ`;
}

/** "aujourd’hui", "hier", "il y a 4 semaines" */
export const agoLabel = (days: number) =>
  days === 0 ? "aujourd’hui" : days === 1 ? "hier" : `il y a ${span(days)}`;

/** "aujourd’hui", "demain", "dans 3 jours" */
export const aheadLabel = (days: number) =>
  days === 0 ? "aujourd’hui" : days === 1 ? "demain" : `dans ${span(days)}`;
