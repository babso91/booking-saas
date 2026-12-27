import { describe, expect, it } from "vitest";

import {
  issueGiftCardSchema,
  redeemGiftCardSchema,
  reviewSettingsSchema,
} from "./growth";

describe("growth-tools Zod schemas", () => {
  it("validates gift card issuance and enforces min/max bounds", () => {
    expect(
      issueGiftCardSchema.safeParse({
        amountCents: 6000,
        buyerName: "Claire",
        recipientName: "Julie",
        recipientEmail: "  JULIE@Example.com ",
        validMonths: 12,
        requestId: "22222222-2222-4222-8222-222222222222",
      }).success,
    ).toBe(true);

    expect(
      issueGiftCardSchema.safeParse({
        amountCents: 200,
        buyerName: "Claire",
        recipientName: "Julie",
        requestId: "22222222-2222-4222-8222-222222222222",
      }).success,
    ).toBe(false);
  });

  it("validates partial/full gift card redemption payload", () => {
    expect(
      redeemGiftCardSchema.safeParse({
        giftCardId: "11111111-1111-4111-8111-111111111111",
        amountCents: 3500,
        requestId: "22222222-2222-4222-8222-222222222222",
      }).success,
    ).toBe(true);
  });

  it("requires an HTTPS Google review URL when enabled is true", () => {
    expect(
      reviewSettingsSchema.safeParse({
        enabled: true,
        googleReviewUrl: "",
        delayHours: 24,
      }).success,
    ).toBe(false);

    expect(
      reviewSettingsSchema.safeParse({
        enabled: true,
        googleReviewUrl: "https://g.page/r/test/review",
        delayHours: 24,
      }).success,
    ).toBe(true);
  });
});
