import { wallDate, wallTime } from "./business-time";

// Higani point 61: only the times that suit her. It narrows what the server
// answered, in the business's own wall clock; it never adds a slot.

export type DayPart = "morning" | "afternoon" | "evening";
export type DayKind = "week" | "weekend";
export type SlotFilter = { part: DayPart | null; days: DayKind | null };

export const NO_FILTER: SlotFilter = { part: null, days: null };

export const dayParts: {
  id: DayPart;
  label: string;
  from: string;
  to: string;
}[] = [
  { id: "morning", label: "Matin", from: "00:00", to: "12:00" },
  { id: "afternoon", label: "Après-midi", from: "12:00", to: "18:00" },
  { id: "evening", label: "Soir", from: "18:00", to: "24:00" },
];

export const dayKinds: { id: DayKind; label: string }[] = [
  { id: "week", label: "En semaine" },
  { id: "weekend", label: "Week-end" },
];

export const isFiltered = (filter: SlotFilter) =>
  filter.part !== null || filter.days !== null;

/** « Matin, week-end » */
export function filterLabel(filter: SlotFilter) {
  const labels = [
    dayParts.find((part) => part.id === filter.part)?.label,
    dayKinds.find((kind) => kind.id === filter.days)?.label,
  ].filter((label) => label !== undefined);
  return labels
    .map((label, index) => (index ? label.toLowerCase() : label))
    .join(", ");
}

/** A slot by its wall clock (`YYYY-MM-DDTHH:MM`, the business's). */
export function suits(filter: SlotFilter, local: string) {
  const part = dayParts.find(({ id }) => id === filter.part);
  const time = wallTime(local);
  if (part && (time < part.from || time >= part.to)) return false;
  if (!filter.days) return true;
  const weekday = new Date(`${wallDate(local)}T12:00:00Z`).getUTCDay();
  return (weekday === 0 || weekday === 6) === (filter.days === "weekend");
}
