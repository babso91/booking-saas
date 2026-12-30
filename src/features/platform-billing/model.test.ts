import { describe, expect, it } from "vitest";

import {
  signatureGiven,
  barcode,
  euros,
  monthsOffered,
  offerFor,
  pageStop,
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

describe("the free trial and the page's stop", () => {
  const now = Date.parse("2027-01-01T10:00:00Z");
  const at = (days: number) => new Date(now + days * 86_400_000).toISOString();
  const trial = (state: "running" | "secured" | "ended", days: number) =>
    summary({
      bookingStopsAt: state === "secured" ? null : at(days),
      trial: { state, endsAt: at(days), chargesImmediately: days <= 2 },
    });

  it("says nothing to an older account, nor once the card is given", () => {
    expect(pageStop(summary({}), now)).toBeNull();
    expect(pageStop(trial("secured", 9), now)).toBeNull();
  });

  it("stays quiet, insists the last three days, then says it stopped", () => {
    expect(pageStop(trial("running", 8.5), now)).toMatchObject({
      urgency: "calm",
      daysLeft: 9,
    });
    expect(pageStop(trial("running", 3), now)?.urgency).toBe("soon");
    expect(pageStop(trial("running", 0.4), now)?.title).toBe(
      "Dernier jour offert",
    );
    expect(pageStop(trial("ended", 0), now)?.urgency).toBe("closed");
  });

  it("asks how the trial was once paid, never over what reopens her page", () => {
    const due = { trialFeedbackDue: true };
    expect(pageStop(summary(due), now)?.action).toBe("Raconter");
    expect(pageStop({ ...trial("ended", 0), ...due }, now)?.urgency).toBe(
      "closed",
    );
  });

  it("warns of a late payment and of the week after a subscription ended", () => {
    const stops = { bookingStopsAt: at(5) };
    expect(
      pageStop(summary({ ...stops, state: "past_due" }), now)?.action,
    ).toBe("Vérifier ma carte");
    expect(pageStop(summary({ ...stops, state: "ended" }), now)?.action).toBe(
      "Reprendre",
    );
  });

  it("never takes an abandoned card for a given one, on the same plan", () => {
    const target = { plan: "core", cadence: "monthly" } as const;
    expect(paymentOutcome(trial("running", 9), target)).toBe("failed");
    expect(paymentOutcome(trial("secured", 9), target)).toBe("paid");
    const early = summary({
      trial: { state: "not_started", endsAt: null, chargesImmediately: false },
    });
    expect(paymentOutcome(early, target)).toBe("failed");
    expect(paymentOutcome({ ...early, trial: null }, target)).toBe("paid");
  });
});

describe("Signature with nothing to pay", () => {
  const given: Partial<Summary> = {
    plan: "signature",
    state: "active",
    trial: null,
    bookingStopsAt: null,
    cancellation: null,
  };

  it("is said only when it is certain nothing was ever paid", () => {
    expect(signatureGiven(summary(given), true)).toBe(true);
    expect(signatureGiven(summary(given), false)).toBe(false);
  });

  it("is never said to another account", () => {
    const over: Partial<Summary>[] = [
      { plan: "core" },
      { state: "past_due" },
      { bookingStopsAt: "2027-02-01T00:00:00Z" },
      {
        trial: {
          state: "not_started",
          endsAt: null,
          chargesImmediately: false,
        },
      },
      { trial: undefined },
      {
        pending: {
          commandId: "c1",
          status: "requires_action",
          target: { plan: "signature", cadence: "monthly" },
          effectiveAt: null,
        },
      },
    ];
    for (const other of over)
      expect(signatureGiven(summary({ ...given, ...other }), true)).toBe(false);
  });
});
