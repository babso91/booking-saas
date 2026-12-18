import type { ClaimedEmail } from "../schemas/claimed-email";
import type { EmailAttachment } from "../transport/types";

function escapeText(value: string) {
  return value
    .replaceAll("\\", "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replaceAll(",", "\\,")
    .replaceAll(";", "\\;");
}

/** RFC 5545 folds at 75 UTF-8 octets, including the continuation space. */
function fold(line: string) {
  let result = "";
  let bytes = 0;
  for (const char of line) {
    const length = Buffer.byteLength(char);
    if (bytes + length > 75) {
      result += "\r\n ";
      bytes = 1;
    }
    result += char;
    bytes += length;
  }
  return result;
}

function utcStamp(value: string | Date) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toISOString().replace(/[-:]|\.\d{3}/g, "")
    : null;
}

export function calendarAttachment(
  email: ClaimedEmail,
  generatedAt = new Date(),
): EmailAttachment | undefined {
  if (
    email.type !== "booking_confirmation" &&
    email.type !== "appointment_changed"
  ) {
    return;
  }
  const { appointment, business } = email;
  const start = utcStamp(appointment.startsAt);
  const end = utcStamp(appointment.endsAt);
  const stamp = utcStamp(generatedAt);
  if (!start || !end || !stamp || end <= start) return;

  const title = escapeText(`${appointment.serviceName} · ${business.name}`);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Higani//Rendez-vous//FR",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${appointment.id}@higani.com`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SEQUENCE:${appointment.version}`,
    `SUMMARY:${title}`,
    ...(business.location ? [`LOCATION:${escapeText(business.location)}`] : []),
    ...["-P1D", "-PT1H"].flatMap((trigger) => [
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `TRIGGER:${trigger}`,
      `DESCRIPTION:${title}`,
      "END:VALARM",
    ]),
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ];
  return {
    filename: "rendez-vous.ics",
    contentType: "text/calendar",
    content: Buffer.from(lines.map(fold).join("\r\n")).toString("base64"),
  };
}
