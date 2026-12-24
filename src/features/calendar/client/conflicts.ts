import type { CalendarConflictDto } from "@/features/calendar/data/connection";

/** Conflicts are read a year ahead (the action accepts 400 days at most). */
export const CONFLICT_HORIZON_MS = 365 * 86_400_000;

export type Overlap = {
  appointmentId: string;
  startsAt: string;
  endsAt: string;
  events: { calendarId: string; startsAt: string; endsAt: string }[];
};

/** One entry per appointment, with every Google event it overlaps. */
export function overlapsOf(conflicts: CalendarConflictDto[]): Overlap[] {
  const found = new Map<string, Overlap>();
  for (const row of conflicts) {
    const overlap = found.get(row.appointmentId) ?? {
      appointmentId: row.appointmentId,
      startsAt: row.appointmentStartsAt,
      endsAt: row.appointmentEndsAt,
      events: [],
    };
    overlap.events.push({
      calendarId: row.calendarId,
      startsAt: row.eventStartsAt,
      endsAt: row.eventEndsAt,
    });
    found.set(row.appointmentId, overlap);
  }
  return [...found.values()];
}

/** Civil `YYYY-MM-DD` and `HH:MM` of an instant in the business's zone. */
export function civil(at: string, timeZone: string) {
  const [date, time] = new Intl.DateTimeFormat("sv-SE", {
    timeZone,
    dateStyle: "short",
    timeStyle: "short",
  })
    .format(new Date(at))
    .split(" ") as [string, string];
  return { date, time };
}

/** "11:00 – 12:00", or what an event longer than the day comes to. */
export function eventHours(
  event: { startsAt: string; endsAt: string },
  day: string,
  timeZone: string,
) {
  const start = civil(event.startsAt, timeZone);
  const end = civil(event.endsAt, timeZone);
  const before = start.date < day || start.time === "00:00";
  const after = end.date > day;
  if (before && after) return "toute la journée";
  if (before) return `jusqu’à ${end.time}`;
  if (after) return `dès ${start.time}`;
  return `${start.time} – ${end.time}`;
}
