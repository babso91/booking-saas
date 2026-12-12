export type IcalEventInput = {
  id: string;
  version: number;
  startsAt: string;
  endsAt: string;
  updatedAt: string;
  serviceName: string;
  clientName: string;
};

/** Escapes RFC 5545 TEXT values (`\`, `;`, `,`, newlines). */
export function escapeIcalText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

/** Formats an ISO instant as RFC 5545 UTC `YYYYMMDDTHHMMSSZ`. */
export function formatIcalUtc(iso: string): string {
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}T` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}Z`
  );
}

/** Folds lines at 75 characters using CRLF + single space per RFC 5545 §3.1. */
export function foldIcalLine(line: string): string {
  if (line.length <= 75) return line;
  const chunks: string[] = [];
  chunks.push(line.slice(0, 75));
  let offset = 75;
  while (offset < line.length) {
    chunks.push(` ${line.slice(offset, offset + 74)}`);
    offset += 74;
  }
  return chunks.join("\r\n");
}

/**
 * Generates a full RFC 5545 VCALENDAR feed compatible with Apple Calendar
 * (iCloud), Outlook, and Google Calendar.
 */
export function buildIcalCalendarFeed(params: {
  businessName: string;
  events: readonly IcalEventInput[];
  generatedAt?: string;
}): string {
  const dtstamp = formatIcalUtc(params.generatedAt ?? new Date().toISOString());
  const calName = escapeIcalText(`${params.businessName} — Agenda Higani`);

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Higani//Agenda Pro//FR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${calName}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT15M",
    "X-PUBLISHED-TTL:PT15M",
  ];

  for (const ev of params.events) {
    const summary = escapeIcalText(
      ev.clientName ? `${ev.serviceName} — ${ev.clientName}` : ev.serviceName,
    );
    lines.push(
      "BEGIN:VEVENT",
      `UID:higani-${ev.id}@higani.com`,
      `DTSTAMP:${dtstamp}`,
      `LAST-MODIFIED:${formatIcalUtc(ev.updatedAt)}`,
      `SEQUENCE:${Math.max(0, Math.trunc(ev.version))}`,
      `DTSTART:${formatIcalUtc(ev.startsAt)}`,
      `DTEND:${formatIcalUtc(ev.endsAt)}`,
      `SUMMARY:${summary}`,
      "STATUS:CONFIRMED",
      "END:VEVENT",
    );
  }

  lines.push("END:VCALENDAR");
  return `${lines.map(foldIcalLine).join("\r\n")}\r\n`;
}

export function toWebcalUrl(httpsUrl: string): string {
  return httpsUrl.replace(/^https?:\/\//i, "webcal://");
}
