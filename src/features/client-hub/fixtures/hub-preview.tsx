"use client";

import { useState } from "react";

import type { BalanceDto } from "@/features/client-payments/contracts";
import {
  installStripe,
  wait,
} from "@/features/experience/fixtures/fake-stripe";

import { HubAppointmentDetail } from "../components/appointment-detail";
import { HubRoot } from "../components/hub-shell";
import type {
  ClientHubAppointmentDetailDto,
  ClientHubProfileDto,
} from "../types";

// Her space, tried without an account, a server or Stripe: this page answers
// its own requests. The screens are the real ones.

const BUSINESS = "10000000-0000-4000-8000-000000000001";
const VISIT = "20000000-0000-4000-8000-000000000001";

export type HubPreviewState = "reste" | "domicile" | "regle" | "rendu" | "lent";

function installFakes(state: HubPreviewState) {
  const real = window.fetch.bind(window);
  const travel = state === "domicile" ? 1200 : 0;
  const total = 9500 + travel;
  const deposit = 2850;
  let balance: BalanceDto = {
    totalCents: total,
    dueCents: total - deposit,
    paidCents: 0,
    refunding: state === "rendu",
    refundedCents: 0,
    ifCancelled: null,
  };
  const settle = () => {
    balance = { ...balance, dueCents: null, paidCents: total - deposit };
  };
  if (state === "regle") settle();
  const place = {
    name: "Studio Mila",
    slug: "studio-mila",
    timezone: "Europe/Paris",
    location: "Lyon",
  };
  const profile: ClientHubProfileDto = {
    email: "camille@exemple.fr",
    businesses: [
      {
        ...place,
        businessId: BUSINESS,
        customer: { firstName: "Camille", lastName: "Martin" },
      },
    ],
  };
  const startsAt = Date.now() - 100 * 60_000;
  const visit: ClientHubAppointmentDetailDto = {
    id: VISIT,
    status: "confirmed",
    startsAt: new Date(startsAt).toISOString(),
    endsAt: new Date(startsAt + 90 * 60_000).toISOString(),
    serviceName: "Pose volume russe",
    durationMinutes: 90,
    priceCents: 9500,
    currency: "EUR",
    business: { ...place, cancellationPolicy: null },
  };
  window.fetch = async (input, init) => {
    const url = new URL(
      input instanceof Request ? input.url : String(input),
      window.location.href,
    );
    if (!url.pathname.startsWith("/api/client-hub/")) return real(input, init);
    await wait(250);
    const data = url.pathname.endsWith("/me")
      ? profile
      : url.pathname.endsWith("/balance")
        ? init?.method === "POST"
          ? {
              paymentId: VISIT,
              account: "acct_apercu",
              amount: balance.dueCents,
              clientSecret: "apercu",
            }
          : balance
        : visit;
    return new Response(JSON.stringify({ data }), {
      headers: {
        "Content-Type": "application/json",
        "x-client-hub-account": "apercu",
      },
    });
  };
  // Stripe's signed answer comes a little after hers; never, when « lent ».
  installStripe(() => {
    if (state !== "lent") setTimeout(settle, 2_500);
  });
}

export function HubPreview({ state }: { state: HubPreviewState }) {
  useState(() => {
    if (typeof window !== "undefined") installFakes(state);
  });
  return (
    <HubRoot>
      <HubAppointmentDetail
        businessId={BUSINESS}
        appointmentId={VISIT}
        cardKey="pk_test_apercu"
      />
    </HubRoot>
  );
}
