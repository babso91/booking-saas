import { describe, expect, it } from "vitest";

import {
  allowedWeekdaysForPostalCode,
  effectiveTravelBufferMinutes,
  estimateDriveMinutes,
  evaluatePostalCodeForWeekday,
  formatArrivalWindow,
  haversineDistanceKm,
  parsePostalCodeList,
  postalCodeMatchesPattern,
} from "./travel-matching";

const RENNES_TOURS = [
  {
    weekday: 1,
    label: "Rennes Nord",
    postalCodes: ["35000", "35700", "35830"],
  },
  { weekday: 2, label: "Rennes Sud", postalCodes: ["35200", "35136"] },
  { weekday: 4, label: "Ille-et-Vilaine", postalCodes: ["35"] },
];

describe("postalCodeMatchesPattern", () => {
  it("matches exact 5-digit codes and department prefixes", () => {
    expect(postalCodeMatchesPattern("35700", "35700")).toBe(true);
    expect(postalCodeMatchesPattern("35700", "35")).toBe(true);
    expect(postalCodeMatchesPattern("35700", "357")).toBe(true);
    expect(postalCodeMatchesPattern("35700", "35200")).toBe(false);
    expect(postalCodeMatchesPattern("invalid", "35")).toBe(false);
  });
});

describe("evaluatePostalCodeForWeekday & allowedWeekdaysForPostalCode", () => {
  it("allows matching tour zone on Monday and blocks mismatched zone with helpful weekdays", () => {
    const monOk = evaluatePostalCodeForWeekday("35700", 1, RENNES_TOURS);
    expect(monOk).toEqual({
      allowed: true,
      reason: "matched_zone",
      zoneLabel: "Rennes Nord",
    });

    const monBlocked = evaluatePostalCodeForWeekday("35200", 1, RENNES_TOURS);
    expect(monBlocked.allowed).toBe(false);
    if (!monBlocked.allowed) {
      expect(monBlocked.dayZones).toEqual(["Rennes Nord"]);
      // Tuesday (Rennes Sud), Thursday (35 prefix), plus unrestricted days (0,3,5,6).
      expect(monBlocked.allowedWeekdays).toContain(2);
      expect(monBlocked.allowedWeekdays).toContain(4);
      expect(monBlocked.allowedWeekdays).not.toContain(1);
    }
  });

  it("leaves weekdays without zones unrestricted", () => {
    const wed = evaluatePostalCodeForWeekday("75011", 3, RENNES_TOURS);
    expect(wed).toEqual({ allowed: true, reason: "unrestricted" });

    const parisDays = allowedWeekdaysForPostalCode("75011", RENNES_TOURS);
    expect(parisDays).toEqual([0, 3, 5, 6]);
  });
});

describe("effectiveTravelBufferMinutes", () => {
  it("uses travel buffer only when mobile, never shrinking service buffer", () => {
    expect(effectiveTravelBufferMinutes(10, 30, true)).toBe(30);
    expect(effectiveTravelBufferMinutes(45, 30, true)).toBe(45);
    expect(effectiveTravelBufferMinutes(10, 30, false)).toBe(10);
  });
});

describe("formatArrivalWindow", () => {
  it("formats exact time when window is 0 and ranges otherwise", () => {
    expect(formatArrivalWindow("14:00", 0)).toBe("14h00");
    expect(formatArrivalWindow("14:00", 30)).toBe("14h00 – 14h30");
    expect(formatArrivalWindow("09h45", 30)).toBe("09h45 – 10h15");
    expect(formatArrivalWindow("23:45", 30)).toBe("23h45 – 00h15");
  });
});

describe("haversineDistanceKm & estimateDriveMinutes", () => {
  it("estimates zero-cost distance and drive time between Balma and Muret (~Toulouse)", () => {
    const balma = { lat: 43.611, lng: 1.499 };
    const muret = { lat: 43.46, lng: 1.326 };
    const km = haversineDistanceKm(balma, muret);
    expect(km).toBeGreaterThan(18);
    expect(km).toBeLessThan(26);

    const mins = estimateDriveMinutes(balma, muret);
    expect(mins).toBeGreaterThanOrEqual(35);
    expect(mins).toBeLessThanOrEqual(65);
  });
});

describe("parsePostalCodeList", () => {
  it("splits commas, semicolons, and spaces while deduplicating", () => {
    expect(parsePostalCodeList("35000, 35700; 35200 35000")).toEqual([
      "35000",
      "35700",
      "35200",
    ]);
  });
});
