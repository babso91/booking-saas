import { addDays, businessMinute, businessToday } from "./business-time";
import type { WaitlistCommand } from "./api";

// The moments that suit someone on the waiting list, as the server takes
// them (docs/WAITLIST_CONTRACT.md): days of the business within 14 days and
// its horizon, five at most, and a part of the day.

export const MAX_DAYS = 5;

export const PERIODS = [
  { id: "day", label: "Toute la journée", start: 0, end: 1440 },
  { id: "morning", label: "Avant 12 h", start: 0, end: 720 },
  { id: "afternoon", label: "12 h à 18 h", start: 720, end: 1080 },
  { id: "evening", label: "Après 18 h", start: 1080, end: 1440 },
] as const;
export type Period = (typeof PERIODS)[number]["id"];

/** Among the days she can book, those the list takes. */
export const waitlistDays = (bookable: string[]) =>
  bookable.filter((day) => day <= addDays(bookable[0]!, 14));

/** Those already over are left out: the server refuses the whole request. */
export function windowsOf(
  days: string[],
  period: Period,
  timezone: string,
  now = new Date(),
): WaitlistCommand["windows"] {
  const { start, end } = PERIODS.find(({ id }) => id === period)!;
  const today = businessToday(timezone, now);
  const over = end <= businessMinute(timezone, now);
  return [...days]
    .sort()
    .filter((day) => day > today || (day === today && !over))
    .map((localDate) => ({ localDate, startMinute: start, endMinute: end }));
}
