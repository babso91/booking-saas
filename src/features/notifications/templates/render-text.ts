import { weekdayOfLocalDate } from "@/lib/time/local-date";

// The words and the escaping every email shares.

export const WEEKDAYS = [
  "dimanche",
  "lundi",
  "mardi",
  "mercredi",
  "jeudi",
  "vendredi",
  "samedi",
];
export const MONTHS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];

/** "samedi 24 octobre 2026", from a business wall clock "YYYY-MM-DDTHH:MM". */
export function formatLocalDate(wallClock: string) {
  const date = wallClock.slice(0, 10);
  const [year, month, day] = date.split("-").map(Number);
  return `${WEEKDAYS[weekdayOfLocalDate(date)]} ${day} ${MONTHS[month! - 1]} ${year}`;
}

/** "9 h 30", "14 h". */
export function formatLocalTime(wallClock: string) {
  const [hours, minutes] = wallClock.slice(11, 16).split(":");
  const h = String(Number(hours));
  return minutes === "00" ? `${h} h` : `${h} h ${minutes}`;
}

/** "45 min", "1 h", "1 h 30". */
export function formatDuration(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
}

/** One line of text: control characters (CR, LF…) become spaces. */
export function singleLine(value: string) {
  return value
    .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
