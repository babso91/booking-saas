import { describe, expect, it } from "vitest";

import {
  CRAFT_QUOTE_PRESETS,
  MAX_QUOTE_SUBTOTAL_CENTS,
  buildQuoteShareMessage,
  computeGroupQuoteTotals,
  createLineFromCatalogService,
  depositLegalSummary,
  formatQuoteDuration,
} from "./model";
import { createIdempotencyKey } from "./request-id";
import { groupQuoteDraftSchema, opaqueQuoteTokenSchema } from "./schemas";

describe("group-quotes model & schemas", () => {
  it("computes multi-line totals, discount and arrhes accurately", () => {
    const totals = computeGroupQuoteTotals({
      lines: [
        {
          id: "a",
          label: "Mariée",
          quantity: 1,
          unitPriceCents: 16000,
          unitDurationMinutes: 90,
        },
        {
          id: "b",
          label: "Invitée",
          quantity: 3,
          unitPriceCents: 6500,
          unitDurationMinutes: 45,
        },
      ],
      discountPercent: 10,
      depositMode: "arrhes",
      depositPercent: 30,
    });

    expect(totals.totalPeopleOrUnits).toBe(4);
    expect(totals.totalDurationMinutes).toBe(225);
    expect(totals.subtotalCents).toBe(35500);
    expect(totals.discountCents).toBe(3550);
    expect(totals.totalCents).toBe(31950);
    expect(totals.depositCents).toBe(9585);
    expect(totals.remainingCents).toBe(22365);
    expect(formatQuoteDuration(totals.totalDurationMinutes)).toBe("3 h 45");
  });

  it("creates a line directly from a catalog service with its serviceId", () => {
    const line = createLineFromCatalogService(
      {
        id: "11111111-1111-4111-8111-111111111111",
        name: "Maquillage mariée",
        priceCents: 16000,
        durationMinutes: 90,
      },
      1,
    );
    expect(line.serviceId).toBe("11111111-1111-4111-8111-111111111111");
    expect(line.label).toBe("Maquillage mariée");
    expect(line.unitPriceCents).toBe(16000);
    expect(line.unitDurationMinutes).toBe(90);
    expect(line.quantity).toBe(1);
  });

  it("validates opaque 64-hex quote tokens and rejects PII-bearing payloads", () => {
    expect(opaqueQuoteTokenSchema.safeParse("a".repeat(64)).success).toBe(true);
    expect(
      opaqueQuoteTokenSchema.safeParse("eyJjbGllbnROYW1lIjoiU2FyYWgifQ.sig")
        .success,
    ).toBe(false);
    expect(
      groupQuoteDraftSchema.safeParse({
        ...CRAFT_QUOTE_PRESETS[0]!.draft,
        clientName: "Camille",
        eventDate: "2027-06-12",
      }).success,
    ).toBe(true);
  });

  it("generates unique non-zero v4 UUID idempotency keys", () => {
    const a = createIdempotencyKey();
    const b = createIdempotencyKey();
    expect(a).not.toBe(b);
    expect(a).not.toBe("00000000-0000-4000-8000-000000000000");
    expect(a).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it("produces legal arrhes summary and WhatsApp share copy", () => {
    const draft = {
      ...CRAFT_QUOTE_PRESETS[0]!.draft,
      clientName: "Yasmine",
      eventDate: "2027-06-12",
    };
    const totals = computeGroupQuoteTotals(draft);
    expect(depositLegalSummary("arrhes", totals.depositCents)).toContain(
      "L214-1",
    );
    const msg = buildQuoteShareMessage({
      businessName: "Maison Yasmine",
      draft,
      totals,
      quoteUrl: "https://app.higani.com/devis/" + "a".repeat(64),
    });
    expect(msg).toContain("Bonjour Yasmine");
    expect(msg).toContain("Maison Yasmine");
    expect(msg).toContain("arrhes");
  });

  it("rejects null or missing numeric line fields and totals above the 1 000 000 € cap", () => {
    const base = {
      ...CRAFT_QUOTE_PRESETS[0]!.draft,
      clientName: "Camille",
      eventDate: "2027-06-12",
      clientId: "11111111-1111-4111-8111-111111111111",
    };
    expect(groupQuoteDraftSchema.safeParse(base).success).toBe(true);

    // NULL / missing quantity, unitPriceCents, unitDurationMinutes must fail
    for (const field of [
      "quantity",
      "unitPriceCents",
      "unitDurationMinutes",
    ] as const) {
      const withNull = {
        ...base,
        lines: [{ ...base.lines[0]!, [field]: null }],
      };
      expect(groupQuoteDraftSchema.safeParse(withNull).success).toBe(false);

      const withMissing = {
        ...base,
        lines: [{ ...base.lines[0]!, [field]: undefined }],
      };
      expect(groupQuoteDraftSchema.safeParse(withMissing).success).toBe(false);
    }

    // 5 max lines (5 × 50 × 100 000 € = 25 000 000 € > 32-bit integer) must be rejected
    const overflowingLines = Array.from({ length: 5 }, (_, i) => ({
      id: `big-${i}`,
      label: `Ligne ${i + 1}`,
      quantity: 50,
      unitPriceCents: 10_000_000,
      unitDurationMinutes: 60,
    }));
    expect(
      groupQuoteDraftSchema.safeParse({ ...base, lines: overflowingLines })
        .success,
    ).toBe(false);

    // Exactly at MAX_QUOTE_SUBTOTAL_CENTS (1 000 000 €) is accepted
    const atCap = {
      ...base,
      lines: [
        {
          id: "cap",
          label: "Prestation événementielle",
          quantity: 10,
          unitPriceCents: MAX_QUOTE_SUBTOTAL_CENTS / 10,
          unitDurationMinutes: 60,
        },
      ],
    };
    expect(groupQuoteDraftSchema.safeParse(atCap).success).toBe(true);

    // Deposit mode active with depositPercent < 5 is rejected
    expect(
      groupQuoteDraftSchema.safeParse({
        ...base,
        depositMode: "deposit",
        depositPercent: 2,
      }).success,
    ).toBe(false);
  });
});
