"use client";

import { useState } from "react";

import type { PublicCatalog } from "@/features/catalog/model";
import type {
  PaymentPolicy,
  PublicBusiness,
} from "@/features/public-booking/client/api";
import { addDays } from "@/features/public-booking/client/business-time";
import { PublicBooking } from "@/features/public-booking/components/public-booking";
import type { SiteConfig } from "../engine/config";

import { showcaseOf } from "../catalog/model";
import { MiniSite } from "../mini-site";
import { installStripe, wait } from "./fake-stripe";

// Paying to book, tried without an account, a server or Stripe: this page
// answers its own requests and draws a look-alike of the card's fields. The
// journey itself is the real one.

type PreviewPolicy = PaymentPolicy | { mode: "none" };

function installFakes(policy: PreviewPolicy, catalog: PublicCatalog) {
  const real = window.fetch.bind(window);
  const services = catalog.groups.flatMap((group) => group.services);
  let sent = 0;
  const answer = (data: unknown) =>
    new Response(JSON.stringify({ data }), {
      headers: { "Content-Type": "application/json" },
    });
  window.fetch = async (input, init) => {
    const url = new URL(
      input instanceof Request ? input.url : String(input),
      window.location.href,
    );
    if (!url.pathname.startsWith("/api/")) return real(input, init);
    await wait(250);
    if (url.pathname.endsWith("/policy")) return answer(policy);
    if (url.pathname === "/api/waitlist/requests")
      return answer({ activeUntil: new Date().toISOString() });
    if (url.pathname === "/api/public/booking-requests") {
      const form = init?.body instanceof FormData ? init.body : null;
      const asked = JSON.parse(String(form?.get("request") ?? init?.body));
      const service = services.find((item) => item.id === asked.serviceId)!;
      return answer({
        bookingRequest: {
          id: crypto.randomUUID(),
          status: "pending",
          businessName: "Studio Mila",
          serviceName: service.name,
          requestedStartsAt: asked.startsAt,
          requestedDurationMinutes: asked.expectedDurationMinutes,
          requestedPriceCents: asked.expectedPriceCents,
          currency: "EUR",
          expiresAt: new Date(
            Math.min(Date.now() + 86_400_000, Date.parse(asked.startsAt)),
          ).toISOString(),
          photoCount: form?.getAll("photos").length ?? 0,
          replayed: false,
        },
      });
    }
    if (url.pathname.endsWith("/checkout")) {
      const { acceptedCents } = JSON.parse(String(init?.body));
      return answer({
        checkoutId: crypto.randomUUID(),
        account: "acct_apercu",
        amount: acceptedCents,
        mode: policy.mode,
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        clientSecret: "apercu",
      });
    }
    if (url.pathname.endsWith("/status"))
      return answer({
        state: (sent += 1) < 2 ? "pending" : "confirmed",
        appointmentId: "apercu",
      });
    const slotsOf = (date: string) =>
      ["09:30", "11:00", "14:00", "16:30"].map((time) => ({
        startsAt: `${date}T${time}:00.000Z`,
        endsAt: `${date}T${time}:00.000Z`,
        localStartsAt: `${date}T${time}`,
        localEndsAt: `${date}T${time}`,
      }));
    const date = url.searchParams.get("date") ?? "";
    const through = url.searchParams.get("through");
    if (through) {
      const days = [];
      for (let day = date; day <= through; day = addDays(day, 1))
        days.push({ date: day, slots: slotsOf(day) });
      return answer({ days });
    }
    const service = services.find(
      (item) => item.id === url.searchParams.get("serviceId"),
    )!;
    const chosen = url.searchParams.get("optionChoiceIds")?.split(",") ?? [];
    const options = service.options.flatMap((option) =>
      option.choices
        .filter((choice) => chosen.includes(choice.id))
        .map((choice) => ({ ...choice, question: option.question })),
    );
    return answer({
      date,
      timezone: "Europe/Paris",
      slots: slotsOf(date),
      quote: {
        serviceName: service.name,
        durationMinutes: options.reduce(
          (sum, choice) => sum + choice.durationDeltaMinutes,
          service.durationMinutes,
        ),
        priceCents: options.reduce(
          (sum, choice) => sum + choice.priceDeltaCents,
          service.priceCents,
        ),
        currency: "EUR",
        options: options.map((choice) => ({
          question: choice.question,
          label: choice.label,
          priceDeltaCents: choice.priceDeltaCents,
          durationDeltaMinutes: choice.durationDeltaMinutes,
        })),
      },
    });
  };

  installStripe(() => (sent = 0));
}

export function PaymentPreview({
  policy,
  business,
  catalog,
  config,
  fontClasses,
  paused,
}: {
  paused: boolean;
  policy: PreviewPolicy;
  business: PublicBusiness;
  catalog: PublicCatalog;
  /** Her site around it, or her plain booking page. */
  config: SiteConfig | null;
  fontClasses: string;
}) {
  useState(() => {
    if (typeof window !== "undefined") installFakes(policy, catalog);
  });
  return config ? (
    <MiniSite
      config={config}
      catalog={showcaseOf(catalog)}
      photoBase="/apercu-sans-photo"
      booking={{ business, catalog, cardKey: "pk_test_apercu", paused }}
      fontClasses={fontClasses}
    />
  ) : (
    <PublicBooking
      business={business}
      catalog={catalog}
      cardKey="pk_test_apercu"
      paused={paused}
    />
  );
}
