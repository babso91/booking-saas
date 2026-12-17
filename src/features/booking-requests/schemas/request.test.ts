import { describe, expect, it } from "vitest";

import {
  approveBookingRequestSchema,
  createBookingRequestSchema,
  declineBookingRequestSchema,
} from "./request";

describe("booking-requests Zod schemas", () => {
  it("validates a tattoo/field project request and normalizes email & empty optionals", () => {
    const res = createBookingRequestSchema.safeParse({
      slug: "atelier-encre",
      serviceId: "11111111-1111-4111-8111-111111111111",
      requestedStartsAt: "2026-12-20T14:00:00+01:00",
      requestId: "22222222-2222-4222-8222-222222222222",
      firstName: "Lucas",
      lastName: "   ",
      email: "  LUCAS@Example.com ",
      phone: "06 12 34 56 78",
      projectBrief: "Avant-bras interne, 14 cm, style fineline noir.",
    });

    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.email).toBe("lucas@example.com");
      expect(res.data.lastName).toBeUndefined();
    }
  });

  it("validates pro approval with adjusted duration & price, and rejects invalid bounds", () => {
    const ok = approveBookingRequestSchema.safeParse({
      bookingRequestId: "11111111-1111-4111-8111-111111111111",
      durationMinutes: 180,
      priceCents: 45000,
      proResponseNote: "Prévoir 3 h pour cette pièce.",
    });
    expect(ok.success).toBe(true);

    const bad = approveBookingRequestSchema.safeParse({
      bookingRequestId: "11111111-1111-4111-8111-111111111111",
      durationMinutes: 900,
    });
    expect(bad.success).toBe(false);
  });

  it("validates decline payload with optional reason", () => {
    expect(
      declineBookingRequestSchema.safeParse({
        bookingRequestId: "11111111-1111-4111-8111-111111111111",
        reason: "Projet hors style.",
      }).success,
    ).toBe(true);
  });
});
