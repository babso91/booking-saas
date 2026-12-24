import { describe, expect, it } from "vitest";

import {
  barcode,
  euros,
  monthsOffered,
  offerFor,
  paymentOutcome,
  type Offer,
  type Summary,
} from "./model";

const offer = (
  planCode: Offer["planCode"],
  cadence: Offer["cadence"],
  amountMinor: number,
): Offer => ({
  planCode,
  cadence,
  amountMinor,
  priceVersionId: `${planCode}_${cadence}`,
  currency: "EUR",
  displayTaxMode: "ttc",
  provisional: true,
});

const offers = [
  offer("core", "month", 2900),
  offer("core", "year", 29000),
  offer("signature", "month", 4900),
  offer("signature", "year", 49000),
];

const summary = (over: Partial<Summary>): Summary => ({
  plan: "core",
  cadence: "monthly",
  state: "active",
  revision: 1,
  renewsAt: null,
  graceUntil: null,
  cancellation: null,
  upcomingAppointments: 0,
  pending: null,
  ...over,
});

describe("her offers", () => {
  it("finds the price of a plan for a cadence", () => {
    expect(offerFor(offers, "signature", "yearly")?.amountMinor).toBe(49000);
    expect(offerFor(offers, "core", "monthly")?.amountMinor).toBe(2900);
  });

  it("says how many months a year offers", () => {
    expect(monthsOffered(offers, "core")).toBe(2);
    expect(monthsOffered(offers, "signature")).toBe(2);
    expect(monthsOffered([offers[0]!], "core")).toBe(0);
  });
});

describe("after Stripe, where her payment stands", () => {
  const target = { plan: "signature" as const, cadence: "monthly" as const };

  it("waits while her change waits for its payment", () => {
    const pending = {
      commandId: "c",
      status: "requested" as const,
      target,
      effectiveAt: null,
    };
    expect(paymentOutcome(summary({ pending }), target)).toBe("waiting");
  });

  it("is paid once her plan became what she paid for", () => {
    expect(paymentOutcome(summary({ plan: "signature" }), target)).toBe("paid");
  });

  it("failed when nothing waits and her plan did not change", () => {
    expect(paymentOutcome(summary({}), target)).toBe("failed");
  });
});

it("a receipt's barcode is the same for the same order", () => {
  expect(barcode("abc")).toEqual(barcode("abc"));
  expect(barcode("abc")).not.toEqual(barcode("abd"));
  expect(barcode("abc").every((w) => w >= 1 && w <= 3)).toBe(true);
});

it("prices read without « ,00 »", () => {
  expect(euros(2900, "EUR").replace(/\s/g, " ")).toBe("29 €");
  expect(euros(950, "EUR").replace(/\s/g, " ")).toBe("9,50 €");
});
