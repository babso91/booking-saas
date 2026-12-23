// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicCatalog } from "@/features/catalog/model";
import type { PublicTravelConfigDto } from "@/features/travel-zones/schemas/travel";

import type { PublicBusiness } from "../client/api";
import { PublicBooking } from "./public-booking";

const MOBILE_SERVICE_ID = "30000000-0000-4000-8000-000000000001";
const STUDIO_SERVICE_ID = "30000000-0000-4000-8000-000000000002";

const BUSINESS: PublicBusiness = {
  slug: "maison-alma",
  name: "Maison Alma",
  description: null,
  location: "Rennes",
  timezone: "Europe/Paris",
  today: "2026-12-17",
  currency: "EUR",
  minimumBookingNoticeMinutes: 60,
  maximumBookingAdvanceDays: 30,
  logoPath: null,
  slotIntervalMinutes: 30,
  waitlistEnabled: false,
  clientTerm: "cliente",
  requireClientPhone: false,
  cancellationPolicy: null,
};

const CATALOG: PublicCatalog = {
  currency: "EUR",
  groups: [
    {
      category: null,
      services: [
        {
          id: MOBILE_SERVICE_ID,
          name: "Pose gel à domicile",
          description: null,
          durationMinutes: 60,
          priceCents: 6500,
          options: [],
        },
        {
          id: STUDIO_SERVICE_ID,
          name: "Manucure au salon",
          description: null,
          durationMinutes: 45,
          priceCents: 4500,
          options: [],
        },
      ],
    },
  ],
};

// 2026-12-17 is a Thursday (weekday 4)
const TRAVEL_CONFIG: PublicTravelConfigDto = {
  enabled: true,
  travelBufferMinutes: 15,
  arrivalWindowMinutes: 30,
  travelFeeCents: 1000,
  requireAccessNotes: true,
  mobileServiceIds: [MOBILE_SERVICE_ID],
  zones: [
    {
      id: "z-thu",
      weekday: 4,
      label: "Rennes Centre",
      postalCodes: ["35000"],
    },
    {
      id: "z-tue",
      weekday: 2,
      label: "Rennes Sud",
      postalCodes: ["35200"],
    },
  ],
};

const SLOT = {
  startsAt: "2026-12-17T13:00:00.000Z",
  endsAt: "2026-12-17T14:00:00.000Z",
  localStartsAt: "2026-12-17T14:00",
  localEndsAt: "2026-12-17T15:00",
};

const postedBodies: unknown[] = [];

beforeEach(() => {
  postedBodies.length = 0;
  window.sessionStorage.clear();

  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(String(input), "http://localhost");

    if (url.pathname.endsWith("/availability")) {
      const serviceId = url.searchParams.get("serviceId");
      const chosen =
        CATALOG.groups[0]!.services.find((s) => s.id === serviceId) ??
        CATALOG.groups[0]!.services[0]!;
      return new Response(
        JSON.stringify({
          data: {
            date: "2026-12-17",
            timezone: "Europe/Paris",
            slots: [SLOT],
            quote: {
              serviceId: chosen.id,
              serviceName: chosen.name,
              durationMinutes: chosen.durationMinutes,
              priceCents: chosen.priceCents,
              currency: "EUR",
              options: [],
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    if (url.pathname === "/api/public/address-search") {
      const q = url.searchParams.get("q") ?? "";
      const suggestions = q.includes("Fréville")
        ? [
            {
              label: "5 Avenue Henri Fréville 35200 Rennes",
              street: "5 Avenue Henri Fréville",
              postalCode: "35200",
              city: "Rennes",
              lat: 48.09,
              lng: -1.67,
            },
          ]
        : [
            {
              label: "14 Rue de Nemours 35000 Rennes",
              street: "14 Rue de Nemours",
              postalCode: "35000",
              city: "Rennes",
              lat: 48.11,
              lng: -1.68,
            },
          ];
      return new Response(JSON.stringify({ suggestions }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url.pathname === "/api/bookings") {
      const body = JSON.parse(String(init?.body ?? "{}"));
      postedBodies.push(body);
      return new Response(
        JSON.stringify({
          data: {
            booking: {
              appointmentId: "50000000-0000-4000-8000-000000000001",
              startsAt: SLOT.startsAt,
              endsAt: SLOT.endsAt,
              timezone: "Europe/Paris",
              serviceName: "Pose gel à domicile",
              durationMinutes: 60,
              priceCents: 6500,
              options: [],
              currency: "EUR",
              businessName: "Maison Alma",
              status: "confirmed",
              replayed: false,
            },
          },
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      );
    }

    return new Response(JSON.stringify({ error: { code: "not_found" } }), {
      status: 404,
    });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("LOT 3 — PublicBooking mobile/at-home client flow", () => {
  it("skips the address step completely for an in-studio service", async () => {
    render(
      <PublicBooking
        business={BUSINESS}
        catalog={CATALOG}
        travelConfig={TRAVEL_CONFIG}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Manucure au salon/i }));
    const slotBtn = await screen.findByRole("button", { name: /14:00/ });
    fireEvent.click(slotBtn);

    expect(
      await screen.findByRole("heading", { name: /Vos coordonnées/i }),
    ).toBeTruthy();
    expect(screen.queryByLabelText(/Votre adresse/i)).toBeNull();
  });

  it("warns immediately when out of zone, shows allowed weekdays, displays travel fee before confirming, and posts travel payload", async () => {
    render(
      <PublicBooking
        business={BUSINESS}
        catalog={CATALOG}
        travelConfig={TRAVEL_CONFIG}
      />,
    );

    // 1. Choose mobile service -> slot
    fireEvent.click(
      screen.getByRole("button", { name: /Pose gel à domicile/i }),
    );
    const slotBtn = await screen.findByRole("button", { name: /14:00/ });
    fireEvent.click(slotBtn);

    // 2. Address step appears with travel fee hint
    expect(
      await screen.findByRole("heading", { name: /Votre adresse/i }),
    ).toBeTruthy();
    expect(screen.getByText(/\+\s*10(?:,00)?\s*€ de déplacement/)).toBeTruthy();

    // 3. Pick an out-of-zone address for Thursday -> immediate warning with Tuesday + submit disabled
    const addressInput = screen.getByRole("textbox", {
      name: /Votre adresse/i,
    });
    fireEvent.change(addressInput, {
      target: { value: "5 Avenue Henri Fréville" },
    });
    const outOption = await screen.findByRole("button", {
      name: /5 Avenue Henri Fréville/i,
    });
    fireEvent.click(outOption);

    expect(screen.getByText(/Secteur non desservi ce jour-là/i)).toBeTruthy();
    expect(screen.getByText(/mardi/i)).toBeTruthy();
    expect(
      (
        screen.getByRole("button", {
          name: /^Continuer$/i,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(
      screen.getByRole("button", { name: /Choisir un autre jour/i }),
    ).toBeTruthy();

    // 4. Pick an in-zone address (35000 on Thursday)
    fireEvent.change(addressInput, { target: { value: "14 Rue de Nemours" } });
    const inOption = await screen.findByRole("button", {
      name: /14 Rue de Nemours/i,
    });
    fireEvent.click(inOption);

    expect(
      screen.getByText(/Secteur couvert ce jour \(Rennes Centre\)/i),
    ).toBeTruthy();

    // Required access notes check
    fireEvent.click(screen.getByRole("button", { name: /^Continuer$/i }));
    expect(screen.getByText(/Indiquez vos consignes d’accès/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Consignes d’accès/i), {
      target: { value: "Interphone Martin, 3e étage" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Continuer$/i }));

    // 5. Contact step
    expect(
      await screen.findByRole("heading", { name: /Vos coordonnées/i }),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/^Prénom/i), {
      target: { value: "Camille" },
    });
    fireEvent.change(screen.getByLabelText(/^Email/i), {
      target: { value: "camille@example.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Continuer$/i }));

    // 6. Review step: travel fee clearly displayed before confirming, no invoice promised
    expect(
      await screen.findByRole("heading", { name: /Vérifiez et confirmez/i }),
    ).toBeTruthy();
    expect(
      screen.getByText(/À votre domicile · 14 Rue de Nemours 35000 Rennes/i),
    ).toBeTruthy();
    expect(screen.getByText(/14h00 – 14h30/)).toBeTruthy();
    expect(screen.getByText(/\+\s*10(?:,00)?\s*€ de déplacement/)).toBeTruthy();
    expect(screen.queryByText(/facture|reçu/i)).toBeNull();

    // 7. Confirm -> POST /api/bookings receives the travel object
    fireEvent.click(
      screen.getByRole("button", { name: /Confirmer la réservation/i }),
    );
    await waitFor(() => expect(postedBodies).toHaveLength(1));

    expect(postedBodies[0]).toMatchObject({
      slug: "maison-alma",
      serviceId: MOBILE_SERVICE_ID,
      startsAt: SLOT.startsAt,
      firstName: "Camille",
      email: "camille@example.test",
      travel: {
        address: "14 Rue de Nemours 35000 Rennes",
        postalCode: "35000",
        city: "Rennes",
        lat: 48.11,
        lng: -1.68,
        accessNotes: "Interphone Martin, 3e étage",
      },
    });
  });
});
