"use client";

import { useEffect, useState } from "react";

import { allowHttp } from "@/features/dashboard/fixtures/allow-http";
import type { quotePlanChangeAction } from "@/features/platform-billing/actions";

import { SubscriptionNotice } from "../components/cancellation";
import { Farewell } from "../components/farewell";
import { PaymentReturn } from "../components/payment-return";
import { TrialFeedback } from "../components/trial-feedback";
import { PlanCheckout } from "../components/plan-checkout";
import {
  offerFor,
  type Cadence,
  type Offer,
  type PlanCode,
  type Summary,
} from "../model";

// Her plan's screens over invented data: nothing is sent, nothing is paid.

const offers: Offer[] = (
  [
    ["core", "month", 2900],
    ["core", "year", 29000],
    ["signature", "month", 4900],
    ["signature", "year", 49000],
  ] as const
).map(([planCode, cadence, amountMinor]) => ({
  planCode,
  cadence,
  amountMinor,
  priceVersionId: `${planCode}_${cadence}`,
  currency: "EUR",
  displayTaxMode: "ttc",
  provisional: true,
}));

/** Just stopped: said plainly first, then the question, which leaves on skip. */
export function FarewellPreview() {
  const [asking, setAsking] = useState(true);
  const [days] = useState(() =>
    [18, 25].map((n) => new Date(Date.now() + n * 86_400_000).toISOString()),
  );
  return (
    <>
      <SubscriptionNotice
        summary={{
          plan: "core",
          cadence: "monthly",
          state: "active",
          revision: 1,
          renewsAt: null,
          graceUntil: null,
          cancellation: { effectiveAt: days[0]!, requestedAt: days[0]! },
          upcomingAppointments: 3,
          bookingStopsAt: days[1]!,
          pending: null,
        }}
      />
      {asking ? (
        <Farewell
          send={() => new Promise((done) => setTimeout(() => done(true), 500))}
          onSkip={() => setAsking(false)}
        />
      ) : null}
    </>
  );
}

export function TrialFeedbackPreview() {
  return (
    <TrialFeedback
      send={() => new Promise((done) => setTimeout(() => done(true), 500))}
    />
  );
}

/** `daysLeft` free days (0: the page stopped); `paid`: back from Stripe. */
export function PlanPreview({
  daysLeft,
  paid,
  soon,
}: {
  daysLeft: number;
  paid: boolean;
  /** Stripe not connected yet. */
  soon?: boolean;
}) {
  useEffect(allowHttp, []);
  const [endsAt] = useState(() =>
    new Date(Date.now() + daysLeft * 86_400_000).toISOString(),
  );
  const chargesImmediately = daysLeft * 24 < 50;
  const summary: Summary = {
    plan: "core",
    cadence: "monthly",
    state: paid ? "trialing" : "active",
    revision: 1,
    renewsAt: paid ? endsAt : null,
    graceUntil: null,
    cancellation: null,
    upcomingAppointments: 3,
    bookingStopsAt: paid ? null : endsAt,
    trial: {
      state: paid ? "secured" : daysLeft > 0 ? "running" : "ended",
      endsAt,
      chargesImmediately,
    },
    pending: null,
  };
  const quote = (async (input: unknown) => {
    const { targetPlan, targetCadence } = input as {
      targetPlan: PlanCode;
      targetCadence: Cadence;
    };
    const amountMinor = offerFor(
      offers,
      targetPlan,
      targetCadence,
    )!.amountMinor;
    const next = new Date();
    next.setMonth(next.getMonth() + (targetCadence === "yearly" ? 12 : 1));
    return {
      ok: true,
      data: {
        quoteId: "apercu",
        currency: "EUR",
        target: { plan: targetPlan, cadence: targetCadence },
        dueNowMinor: chargesImmediately ? amountMinor : 0,
        nextCharge: {
          at: chargesImmediately ? next.toISOString() : endsAt,
          amountMinor,
        },
        effective: { mode: "after_verified_payment" },
        revision: 1,
      },
    };
  }) as unknown as typeof quotePlanChangeAction;

  return paid ? (
    <PaymentReturn initial={summary} offers={offers} />
  ) : (
    <PlanCheckout
      offers={offers}
      summary={summary}
      paidBefore={false}
      interrupted={false}
      askQuote={quote}
      startPayment={
        soon
          ? undefined
          : async () =>
              ({ ok: false, error: { code: "billing_unavailable" } }) as never
      }
    />
  );
}
