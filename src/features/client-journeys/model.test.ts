import { describe, expect, it } from "vitest";

import {
  checkPostalCodeForWeekday,
  computeClientPaymentBreakdown,
  computeGiftCardNetDue,
  formatClientArrivalWindow,
  isSafeHubReceiptPath,
  isValidGiftCardCode,
  normalizeGiftCardCode,
  packageProgress,
  validateClientPhotoFile,
} from "./model";

describe("client-journeys model", () => {
  it("computes deposit, arrhes and card_hold breakdowns accurately", () => {
    expect(
      computeClientPaymentBreakdown(8000, {
        mode: "deposit",
        amountCents: null,
        percent: 30,
        cancelNoticeHours: 24,
        currency: "EUR",
      }),
    ).toEqual({
      dueNowCents: 2400,
      remainingOnSiteCents: 5600,
      isCardHoldOnly: false,
    });

    expect(
      computeClientPaymentBreakdown(12000, {
        mode: "card_hold",
        amountCents: 5000,
        percent: null,
        cancelNoticeHours: 48,
        currency: "EUR",
      }),
    ).toEqual({
      dueNowCents: 0,
      remainingOnSiteCents: 12000,
      isCardHoldOnly: true,
    });
  });

  it("matches postal codes against weekday tour zones and suggests other days", () => {
    const zones = [
      { id: "1", weekday: 2, label: "Rennes Nord", postalCodes: ["35000"] },
      { id: "2", weekday: 4, label: "Rennes Sud", postalCodes: ["35200"] },
    ];
    expect(checkPostalCodeForWeekday("35000", 2, zones)).toEqual({
      covered: true,
      matchedLabel: "Rennes Nord",
      suggestedWeekdays: [],
    });
    expect(checkPostalCodeForWeekday("35200", 2, zones)).toEqual({
      covered: false,
      matchedLabel: null,
      suggestedWeekdays: [4],
    });
  });

  it("formats arrival window, validates photo files, gift cards, packages and receipt URLs", () => {
    expect(formatClientArrivalWindow("14:00", 30)).toBe("14 h 00 – 14 h 30");

    expect(validateClientPhotoFile({ type: "image/jpeg", size: 500_000 })).toBe(
      null,
    );
    expect(
      validateClientPhotoFile({ type: "application/pdf", size: 1000 }),
    ).not.toBeNull();
    expect(
      validateClientPhotoFile({ type: "image/png", size: 3_000_000 }),
    ).not.toBeNull();

    expect(normalizeGiftCardCode(" hig-ab12-cd34 ")).toBe("HIG-AB12-CD34");
    expect(isValidGiftCardCode("hig-ab12-cd34")).toBe(true);
    expect(isValidGiftCardCode("INVALID")).toBe(false);
    expect(computeGiftCardNetDue(6500, 5000)).toEqual({
      appliedCents: 5000,
      netDueCents: 1500,
    });

    expect(
      packageProgress(
        {
          id: "p1",
          title: "Carnet 10 séances",
          serviceName: "Coaching",
          totalSessions: 10,
          remainingSessions: 4,
          expiresAt: "2027-01-01T00:00:00Z",
        },
        new Date("2026-12-15T00:00:00Z"),
      ),
    ).toEqual({
      usedSessions: 6,
      percentRemaining: 40,
      status: "active",
    });

    expect(isSafeHubReceiptPath("/api/client-hub/receipts?id=123")).toBe(true);
    expect(isSafeHubReceiptPath("https://evil.example/receipt.pdf")).toBe(
      false,
    );
  });
});
