"use client";

import { useState } from "react";

import { starts } from "@/features/client-forms/starts";
import type { ClientFormDto } from "@/features/client-forms/types";
import type { BalanceDto } from "@/features/client-payments/contracts";
import {
  installStripe,
  wait,
} from "@/features/experience/fixtures/fake-stripe";

import { sampleTiers } from "@/features/dashboard/fixtures/sample-loyalty";
import { models } from "@/features/loyalty/card/print";
import type {
  ReferralLinkDto,
  TierProgressDto,
} from "@/features/loyalty/growth/data";

import { HubAppointmentDetail } from "../components/appointment-detail";
import { HubHome } from "../components/hub-home";
import { HubRoot } from "../components/hub-shell";
import { HubLoyalty } from "../components/loyalty";
import type {
  ClientHubAppointmentDetailDto,
  ClientHubLoyaltyDto,
  ClientHubProfileDto,
} from "../types";

// Her space, tried without an account, a server or Stripe: this page answers
// its own requests. The screens are the real ones.

const BUSINESS = "10000000-0000-4000-8000-000000000001";
const VISIT = "20000000-0000-4000-8000-000000000001";

export type HubPreviewState =
  | "reste"
  | "domicile"
  | "regle"
  | "rendu"
  | "lent"
  | "annuler"
  | "garde"
  | "carte"
  | "annule"
  | "remis"
  | "questions"
  | "niveaux"
  | "accueil";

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
    refundedByHandCents: 0,
    ifCancelled: null,
    feeIfCancelled: null,
  };
  const settle = () => {
    balance = { ...balance, dueCents: null, paidCents: total - deposit };
  };
  if (state === "regle") settle();
  // Not begun yet: an hour she may cancel, half of the deposit given back,
  // or none of it.
  const ahead = ["annuler", "garde", "carte", "questions"].includes(state);
  const back = state === "garde" ? 0 : deposit / 2;
  if (ahead)
    balance = {
      ...balance,
      dueCents: null,
      ifCancelled: { refundCents: back, keptCents: deposit - back },
    };
  if (state === "carte")
    balance = { ...balance, ifCancelled: null, feeIfCancelled: 2000 };
  if (state === "annule")
    balance = { ...balance, dueCents: null, refundedCents: back };
  if (state === "remis")
    balance = {
      ...balance,
      dueCents: null,
      refundedCents: deposit,
      refundedByHandCents: deposit,
    };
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
  const startsAt = Date.now() + (ahead ? 3 * 24 * 60 : -100) * 60_000;
  let visit: ClientHubAppointmentDetailDto = {
    id: VISIT,
    status: state === "annule" || state === "remis" ? "cancelled" : "confirmed",
    startsAt: new Date(startsAt).toISOString(),
    endsAt: new Date(startsAt + 90 * 60_000).toISOString(),
    serviceName: "Pose volume russe",
    durationMinutes: 90,
    priceCents: 9500,
    currency: "EUR",
    business: { ...place, cancellationPolicy: null },
    ...(ahead
      ? {
          actions: {
            version: 1,
            cancel: {
              allowed: true,
              deadlineAt: new Date(startsAt - 86_400_000).toISOString(),
              reason: null,
            },
            reschedule:
              state !== "garde"
                ? {
                    allowed: true,
                    deadlineAt: new Date(startsAt - 86_400_000).toISOString(),
                    reason: null,
                  }
                : {
                    allowed: false,
                    deadlineAt: null,
                    reason: "policy_cutoff_passed",
                  },
          },
        }
      : {}),
  };
  const cancel = () => {
    visit = { ...visit, status: "cancelled", actions: null };
    const owed = balance.ifCancelled ? back : 0;
    balance = {
      ...balance,
      ifCancelled: null,
      feeIfCancelled: null,
      refunding: owed > 0,
    };
    if (owed)
      setTimeout(() => {
        balance = { ...balance, refunding: false, refundedCents: back };
      }, 8_000);
  };
  const move = (startsAt: string) => {
    visit = {
      ...visit,
      startsAt,
      endsAt: new Date(Date.parse(startsAt) + 90 * 60_000).toISOString(),
      actions: visit.actions && { ...visit.actions, version: 2 },
    };
  };
  const draft = starts.find(({ trade }) => trade === "Coiffure")!.draft;
  let receipt: ClientFormDto["receipt"] = null;
  const forms = (): ClientFormDto[] =>
    state === "questions"
      ? [
          {
            appointmentId: VISIT,
            assignmentId: "30000000-0000-4000-8000-000000000001",
            templateVersionId: "30000000-0000-4000-8000-000000000002",
            title: draft.title,
            businessName: place.name,
            intro: draft.intro,
            status: receipt ? "submitted" : "assigned",
            expiresAt: visit.startsAt,
            canSubmit: !receipt,
            review: draft.review,
            fields: draft.fields,
            receipt,
          },
        ]
      : [];
  const answer = () => {
    receipt = { receiptId: VISIT, submittedAt: new Date().toISOString() };
    return { ...receipt, status: "submitted" };
  };
  const inDays = (days: number) =>
    new Date(Date.now() + days * 86_400_000).toISOString();
  const loyalty: ClientHubLoyaltyDto = {
    programActive: true,
    balance: 60,
    rewards: [
      {
        id: "r1",
        name: "Remise fidélité",
        description: null,
        pointsRequired: 100,
        rewardType: "fixed_discount",
        rewardValue: 1000,
        currency: "EUR",
        serviceName: null,
        eligible: false,
        missingPoints: 40,
      },
    ],
    issuedRewards: [],
  };
  // ?carte=Bonbon: one of the workshop's starting points.
  const model = models[new URLSearchParams(location.search).get("carte") ?? ""];
  const look = model
    ? { v: 1, name: null, letter: null, logo: null, ...model }
    : null;
  const level: TierProgressDto = {
    tiers: sampleTiers,
    tierId: "t3",
    currentValue: 6,
    nextThreshold: 8,
    windowDays: 365,
    windowEnd: inDays(120),
    ruleVersion: 1,
  };
  let referral: ReferralLinkDto | null = null;
  const refer = () =>
    (referral = {
      url: `${window.location.origin}/b/studio-mila?parrainage=aperçu`,
      expiresAt: inDays(90),
      state: "active",
    });
  // Closed on Sundays, a full Wednesday, a few hours left the other days.
  const slotsOn = (date: string) => {
    const weekday = new Date(`${date}T12:00Z`).getUTCDay();
    const hours = [0, 3].includes(weekday)
      ? []
      : ["09:00", "10:30", "11:15", "14:00", "15:45", "17:30"].filter(
          (_, index) => (index + weekday) % 3 !== 0,
        );
    return {
      date,
      timezone: place.timezone,
      slots: hours.map((hour) => {
        // The device's own zone: this preview is tried from France.
        const at = Date.parse(`${date}T${hour}:00`);
        return {
          startsAt: new Date(at).toISOString(),
          endsAt: new Date(at + 90 * 60_000).toISOString(),
          localStartsAt: `${date}T${hour}:00`,
          localEndsAt: `${date}T${hour}:00`,
        };
      }),
    };
  };
  window.fetch = async (input, init) => {
    const url = new URL(
      input instanceof Request ? input.url : String(input),
      window.location.href,
    );
    if (!url.pathname.startsWith("/api/client-hub/")) return real(input, init);
    await wait(250);
    if (url.pathname.endsWith("/cancel")) cancel();
    if (url.pathname.endsWith("/reschedule"))
      move(JSON.parse(String(init?.body)).startsAt);
    const post = init?.method === "POST";
    const data = url.pathname.endsWith("/me")
      ? profile
      : url.pathname.endsWith("/loyalty/card")
        ? { look }
        : url.pathname.endsWith("/loyalty")
          ? loyalty
          : url.pathname.endsWith("/appointments")
            ? { items: [visit], nextCursor: null }
            : url.pathname.endsWith("/ledger")
              ? { items: [], nextCursor: null }
              : url.pathname.endsWith("/tier-progress")
                ? level
                : url.pathname.endsWith("/referral")
                  ? post
                    ? refer()
                    : { offered: true, link: referral }
                  : url.pathname.endsWith("/reschedule-slots")
                    ? slotsOn(url.searchParams.get("date")!)
                    : url.pathname.endsWith("/forms")
                      ? forms()
                      : url.pathname.endsWith("/submission")
                        ? answer()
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
      {state === "accueil" ? (
        <HubHome />
      ) : state === "niveaux" ? (
        <HubLoyalty businessId={BUSINESS} />
      ) : (
        <HubAppointmentDetail
          businessId={BUSINESS}
          appointmentId={VISIT}
          cardKey="pk_test_apercu"
        />
      )}
    </HubRoot>
  );
}
