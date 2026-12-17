import { describe, expect, it } from "vitest";

import {
  buildIcalCalendarFeed,
  escapeIcalText,
  foldIcalLine,
  formatIcalUtc,
  toWebcalUrl,
} from "./ical-builder";

describe("ical-builder (RFC 5545)", () => {
  it("escapes special characters, formats UTC timestamps, and folds lines > 75 chars", () => {
    expect(escapeIcalText("Soin, cils; test\\1\nligne 2")).toBe(
      "Soin\\, cils\\; test\\\\1\\nligne 2",
    );
    expect(formatIcalUtc("2026-12-20T14:30:00.000Z")).toBe("20261220T143000Z");

    const folded = foldIcalLine("SUMMARY:" + "A".repeat(100));
    expect(folded).toContain("\r\n ");
    for (const part of folded.split("\r\n")) {
      expect(part.length).toBeLessThanOrEqual(75);
    }
  });

  it("builds a valid VCALENDAR with VEVENT entries and converts webcal:// URLs", () => {
    const ics = buildIcalCalendarFeed({
      businessName: "Maison Alma",
      generatedAt: "2026-12-13T00:00:00.000Z",
      events: [
        {
          id: "11111111-1111-4111-8111-111111111111",
          version: 2,
          startsAt: "2026-12-20T13:00:00.000Z",
          endsAt: "2026-12-20T14:00:00.000Z",
          updatedAt: "2026-12-13T00:00:00.000Z",
          serviceName: "Rehaussement de cils",
          clientName: "Nadia Ben",
        },
      ],
    });

    expect(ics).toContain("BEGIN:VCALENDAR\r\n");
    expect(ics).toContain("X-WR-CALNAME:Maison Alma — Agenda Higani\r\n");
    expect(ics).toContain(
      "UID:higani-11111111-1111-4111-8111-111111111111@higani.com",
    );
    expect(ics).toContain("SEQUENCE:2\r\n");
    expect(ics).toContain("SUMMARY:Rehaussement de cils — Nadia Ben\r\n");
    expect(ics).toContain("END:VCALENDAR\r\n");

    expect(
      toWebcalUrl("https://app.higani.com/api/calendar/ical/abc.ics"),
    ).toBe("webcal://app.higani.com/api/calendar/ical/abc.ics");
  });
});
