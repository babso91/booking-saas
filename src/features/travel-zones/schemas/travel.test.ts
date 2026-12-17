import { describe, expect, it } from "vitest";

import {
  addressSearchQuerySchema,
  replaceTravelSettingsSchema,
  serviceAddressInputSchema,
} from "./travel";

describe("replaceTravelSettingsSchema", () => {
  it("accepts a valid field & tour configuration and deduplicates postal codes", () => {
    const res = replaceTravelSettingsSchema.safeParse({
      enabled: true,
      travelBufferMinutes: 30,
      arrivalWindowMinutes: 30,
      travelFeeCents: 1500,
      requireAccessNotes: true,
      enRouteEtaMinutes: 15,
      zones: [
        {
          weekday: 1,
          label: "Rennes Nord",
          postalCodes: ["35000", "35700", "35000"],
        },
        {
          weekday: 2,
          label: "Rennes Sud",
          postalCodes: ["35200", "35136"],
        },
      ],
    });

    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.zones[0]?.postalCodes).toEqual(["35000", "35700"]);
    }
  });

  it("rejects duplicate zone labels on the same weekday (case-insensitive)", () => {
    const res = replaceTravelSettingsSchema.safeParse({
      enabled: true,
      travelBufferMinutes: 15,
      arrivalWindowMinutes: 15,
      travelFeeCents: 0,
      requireAccessNotes: false,
      enRouteEtaMinutes: 15,
      zones: [
        { weekday: 1, label: "Rennes Nord", postalCodes: ["35000"] },
        { weekday: 1, label: "rennes nord", postalCodes: ["35700"] },
      ],
    });

    expect(res.success).toBe(false);
  });

  it("rejects invalid arrival window and invalid postal code pattern", () => {
    const badWindow = replaceTravelSettingsSchema.safeParse({
      enabled: true,
      travelBufferMinutes: 15,
      arrivalWindowMinutes: 25,
      travelFeeCents: 0,
      requireAccessNotes: false,
      enRouteEtaMinutes: 15,
      zones: [],
    });
    expect(badWindow.success).toBe(false);

    const badPostal = replaceTravelSettingsSchema.safeParse({
      enabled: true,
      travelBufferMinutes: 15,
      arrivalWindowMinutes: 30,
      travelFeeCents: 0,
      requireAccessNotes: false,
      enRouteEtaMinutes: 15,
      zones: [{ weekday: 1, label: "Paris", postalCodes: ["75ABC"] }],
    });
    expect(badPostal.success).toBe(false);
  });
});

describe("serviceAddressInputSchema", () => {
  it("normalizes empty access notes and validates 5-digit French postcode", () => {
    const ok = serviceAddressInputSchema.safeParse({
      address: "12 Rue de la Paix, 35000 Rennes",
      postalCode: "35000",
      city: "Rennes",
      lat: 48.1173,
      lng: -1.6778,
      accessNotes: "   ",
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.accessNotes).toBeUndefined();
    }

    const bad = serviceAddressInputSchema.safeParse({
      address: "12 Rue de la Paix",
      postalCode: "35",
      city: "Rennes",
    });
    expect(bad.success).toBe(false);
  });
});

describe("addressSearchQuerySchema", () => {
  it("enforces at least 3 chars and clamps limit defaults", () => {
    expect(addressSearchQuerySchema.safeParse({ q: "ab" }).success).toBe(false);
    const ok = addressSearchQuerySchema.safeParse({ q: "12 rue de la paix" });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.limit).toBe(5);
    }
  });
});
