import { describe, expect, it } from "vitest";

import {
  CRAFT_QUOTE_PRESETS,
  buildQuoteShareMessage,
  computeGroupQuoteTotals,
  depositLegalSummary,
  formatQuoteDuration,
} from "./model";
import { encodeSignedQuoteToken, verifySignedQuoteToken } from "./signing";

describe("group-quotes model & HMAC signing", () => {
  it("computes multi-person totals, duration, discount and L214-1 arrhes accurately", () => {
    const wedding = CRAFT_QUOTE_PRESETS.find((p) => p.id === "wedding-makeup")!;
    const totals = computeGroupQuoteTotals({
      ...wedding.draft,
      discountPercent: 10,
    });
    // 9000 + 16000 + 3*6500 = 44500 cents
    expect(totals.subtotalCents).toBe(44500);
    expect(totals.totalPeopleOrUnits).toBe(5);
    expect(totals.totalDurationMinutes).toBe(75 + 90 + 3 * 45);
    expect(totals.discountCents).toBe(4450);
    expect(totals.totalCents).toBe(40050);
    expect(totals.depositCents).toBe(Math.floor((40050 * 30) / 100));
    expect(totals.remainingCents).toBe(totals.totalCents - totals.depositCents);
  });

  it("formats duration and legal deposit summary cleanly in French", () => {
    expect(formatQuoteDuration(45)).toBe("45 min");
    expect(formatQuoteDuration(120)).toBe("2 h");
    expect(formatQuoteDuration(195)).toBe("3 h 15");
    expect(depositLegalSummary("arrhes", 12000)).toContain("L214-1");
    expect(depositLegalSummary("none", 0)).toContain("Aucun règlement");
  });

  it("signs and verifies quote tokens and rejects tampered payloads", () => {
    const preset = CRAFT_QUOTE_PRESETS[0]!;
    const issued = new Date("2026-12-15T12:00:00Z");
    const expires = new Date("2026-12-29T12:00:00Z");
    const token = encodeSignedQuoteToken({
      v: 1,
      businessName: "Studio Yasmine",
      businessSlug: "studio-yasmine",
      issuedAt: issued.toISOString(),
      expiresAt: expires.toISOString(),
      draft: {
        ...preset.draft,
        clientName: "Léa",
        eventDate: "2027-06-12",
      },
    });

    const ok = verifySignedQuoteToken(
      token,
      Date.parse("2026-12-20T12:00:00Z"),
    );
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.expired).toBe(false);
      expect(ok.payload.businessName).toBe("Studio Yasmine");
      expect(ok.payload.draft.clientName).toBe("Léa");
    }

    const expired = verifySignedQuoteToken(
      token,
      Date.parse("2027-01-02T12:00:00Z"),
    );
    expect(expired.ok).toBe(true);
    if (expired.ok) expect(expired.expired).toBe(true);

    // Tamper 1 character in payload -> signature MUST fail
    const tampered = `X${token.slice(1)}`;
    expect(verifySignedQuoteToken(tampered)).toEqual({
      ok: false,
      reason: "invalid_token",
    });
  });

  it("builds a concise French share message", () => {
    const preset = CRAFT_QUOTE_PRESETS[2]!;
    const draft = { ...preset.draft, clientName: "Élodie", eventDate: "" };
    const totals = computeGroupQuoteTotals(draft);
    const msg = buildQuoteShareMessage({
      businessName: "Toutou Mobile",
      draft,
      totals,
      quoteUrl: "https://app.higani.com/devis/abc",
    });
    expect(msg).toContain("Bonjour Élodie");
    expect(msg).toContain("https://app.higani.com/devis/abc");
  });
});
