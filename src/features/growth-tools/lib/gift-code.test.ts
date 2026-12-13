import { describe, expect, it } from "vitest";

import {
  buildGoogleReviewMessage,
  generateGiftCardCode,
  isGiftCardExpired,
  normalizeGiftCardCode,
} from "./gift-code";
import { GIFT_CARD_CODE_RE } from "../schemas/growth";

describe("gift-code helpers", () => {
  it("generates unambiguous HIG-XXXX-XXXX codes matching the SQL constraint", () => {
    for (let i = 0; i < 20; i += 1) {
      const code = generateGiftCardCode();
      expect(code).toMatch(GIFT_CARD_CODE_RE);
      expect(code.slice(4)).not.toMatch(/[01OIL]/);
    }
  });

  it("normalizes user-typed codes and checks expiration", () => {
    expect(normalizeGiftCardCode("hig abcd 2345")).toBe("HIG-ABCD-2345");
    expect(
      isGiftCardExpired(
        "2025-01-01T00:00:00Z",
        Date.parse("2026-01-01T00:00:00Z"),
      ),
    ).toBe(true);
    expect(
      isGiftCardExpired(
        "2027-01-01T00:00:00Z",
        Date.parse("2026-01-01T00:00:00Z"),
      ),
    ).toBe(false);
  });

  it("builds a friendly Google review request message with URL", () => {
    const msg = buildGoogleReviewMessage({
      businessName: "Maison Alma",
      reviewUrl: "https://g.page/r/maison-alma/review",
      clientFirstName: "Nadia",
    });
    expect(msg).toContain("Bonjour Nadia,");
    expect(msg).toContain("Maison Alma");
    expect(msg).toContain("https://g.page/r/maison-alma/review");
  });
});
