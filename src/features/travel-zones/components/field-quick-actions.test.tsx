// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FieldQuickActions } from "./field-quick-actions";

const getDetailsMock = vi.fn();
const markEnRouteMock = vi.fn();

vi.mock("../actions/travel", () => ({
  getAppointmentTravelDetailsAction: (...args: unknown[]) =>
    getDetailsMock(...args),
  markAppointmentEnRouteAction: (...args: unknown[]) =>
    markEnRouteMock(...args),
}));

beforeEach(() => {
  vi.clearAllMocks();
  markEnRouteMock.mockResolvedValue({
    ok: true,
    data: { enRouteNotifiedAt: "2026-12-15T13:45:00.000Z" },
  });
});

afterEach(cleanup);

describe("FieldQuickActions", () => {
  it("renders nothing and makes no server call for an in-studio business even with a client phone", () => {
    const { container } = render(
      <FieldQuickActions
        appointmentId="00000000-0000-4000-8000-000000000001"
        businessName="Maison Alma"
        clientDisplayName="Camille"
        clientPhone="06 12 34 56 78"
        serviceName="Pose complète"
        dateLabel="mardi 15 décembre"
        startTimeLabel="14:00"
        status="confirmed"
        travelEnabled={false}
        lazyLoad
      />,
    );

    expect(container.firstChild).toBeNull();
    expect(screen.queryByText(/En route/i)).toBeNull();
    expect(getDetailsMock).not.toHaveBeenCalled();
  });

  it("renders nothing when travel mode is enabled but the appointment has no service address", async () => {
    getDetailsMock.mockResolvedValueOnce({
      ok: true,
      data: {
        clientPhone: "06 12 34 56 78",
        serviceAddress: null,
        accessNotes: null,
        arrivalWindowMinutes: 0,
        travelFeeCents: 0,
        enRouteNotifiedAt: null,
      },
    });

    const { container } = render(
      <FieldQuickActions
        appointmentId="00000000-0000-4000-8000-000000000002"
        businessName="Maison Alma"
        clientDisplayName="Camille"
        serviceName="Pose complète"
        dateLabel="mardi 15 décembre"
        startTimeLabel="14:00"
        status="confirmed"
        travelEnabled
        lazyLoad
      />,
    );

    await vi.waitFor(() => expect(getDetailsMock).toHaveBeenCalledTimes(1));
    expect(container.firstChild).toBeNull();
    expect(screen.queryByText(/En route/i)).toBeNull();
  });

  it("renders address, arrival window, travel fee, access notes, GPS link, and exact En route buttons for a home appointment", () => {
    render(
      <FieldQuickActions
        appointmentId="00000000-0000-4000-8000-000000000001"
        businessName="Atelier Maëlys"
        clientDisplayName="Camille Laurent"
        clientPhone="06 12 34 56 78"
        serviceName="Rehaussement de cils"
        dateLabel="mardi 15 décembre"
        startTimeLabel="14:00"
        serviceAddress="12 Rue de la Paix, 35000 Rennes"
        accessNotes="Interphone B12, 2e étage"
        arrivalWindowMinutes={30}
        travelFeeCents={1000}
        currency="EUR"
        etaMinutes={15}
        status="confirmed"
        travelEnabled
      />,
    );

    expect(screen.getByText("Déplacement à domicile")).toBeTruthy();
    expect(screen.getByText("12 Rue de la Paix, 35000 Rennes")).toBeTruthy();
    expect(screen.getByText(/14h00 – 14h30/)).toBeTruthy();
    expect(screen.getByText(/Frais de déplacement : \+ 10/)).toBeTruthy();
    expect(screen.getByText(/Interphone B12/)).toBeTruthy();

    const mapsLink = screen.getByRole("link", {
      name: /Ouvrir l’itinéraire GPS/i,
    });
    expect(mapsLink.getAttribute("href")).toContain(
      "https://www.google.com/maps/dir/?api=1&destination=",
    );

    const expectedEnRouteMessage =
      "Bonjour Camille, c’est Atelier Maëlys. Je suis en route pour votre rendez-vous (Rehaussement de cils), j’arrive dans environ 15 min.";

    const enRouteWa = screen.getByRole("link", {
      name: /En route ~15 min \(WhatsApp\)/i,
    });
    expect(enRouteWa.getAttribute("href")).toBe(
      `https://wa.me/33612345678?text=${encodeURIComponent(expectedEnRouteMessage)}`,
    );

    const enRouteSms = screen.getByRole("link", { name: /^SMS$/i });
    expect(enRouteSms.getAttribute("href")).toBe(
      `sms:+33612345678?body=${encodeURIComponent(expectedEnRouteMessage)}`,
    );

    const reminderSms = screen.getByRole("link", { name: /Rappel SMS/i });
    expect(reminderSms.getAttribute("href")).toContain(
      "sms:+33612345678?body=",
    );
  });
});
