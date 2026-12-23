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

// Paying to book, tried without an account, a server or Stripe: this page
// answers its own requests and draws a look-alike of the card's fields. The
// journey itself is the real one. A number ending in 0002 is refused.

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

function installFakes(policy: PaymentPolicy, catalog: PublicCatalog) {
  // Missing over plain http, which is how a phone reaches this page.
  crypto.randomUUID ??= () => {
    const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20)}`;
  };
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

  let number: HTMLInputElement;
  const confirm = async () => {
    await wait(1200);
    if (number.value.replaceAll(" ", "").endsWith("0002"))
      return {
        error: {
          type: "card_error",
          message: "Votre carte a été refusée. Essayez-en une autre.",
        },
      };
    sent = 0;
    return { paymentIntent: { status: "succeeded" } };
  };
  Object.assign(window, {
    Stripe: () => ({
      elements: ({ appearance }: { appearance: { variables: object } }) => ({
        create: () => {
          const look = appearance.variables as Record<string, string>;
          const box = document.createElement("div");
          let ready = () => {};
          return {
            on: (event: string, handler: () => void) => {
              if (event === "ready") ready = handler;
            },
            destroy: () => box.remove(),
            mount: (node: HTMLElement) => {
              box.style.cssText =
                "display:grid;grid-template-columns:1fr 1fr;gap:12px";
              for (const [label, value, wide] of [
                ["Numéro de carte", "4242 4242 4242 4242", true],
                ["Date d’expiration", "12 / 34", false],
                ["Code de sécurité", "123", false],
              ] as const) {
                const field = document.createElement("label");
                field.style.cssText = `display:grid;gap:4px;font:14px ${look.fontFamily};color:${look.colorText};${wide ? "grid-column:1/-1" : ""}`;
                const input = document.createElement("input");
                input.value = value;
                input.inputMode = "numeric";
                input.style.cssText = `min-width:0;height:46px;padding:0 12px;font-size:16px;border-radius:${look.borderRadius};border:1px solid color-mix(in srgb, ${look.colorText} 20%, transparent);background:${look.colorBackground};color:${look.colorText}`;
                field.append(label, input);
                if (wide) number = input;
                box.append(field);
              }
              node.append(box);
              setTimeout(() => ready(), 700);
            },
          };
        },
      }),
      confirmPayment: confirm,
      confirmSetup: confirm,
    }),
  });
}

export function PaymentPreview({
  policy,
  business,
  catalog,
  config,
  fontClasses,
}: {
  policy: PaymentPolicy;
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
      booking={{ business, catalog, cardKey: "pk_test_apercu" }}
      fontClasses={fontClasses}
    />
  ) : (
    <PublicBooking
      business={business}
      catalog={catalog}
      cardKey="pk_test_apercu"
    />
  );
}
