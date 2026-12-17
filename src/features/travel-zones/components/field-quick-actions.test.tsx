// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FieldQuickActions } from "./field-quick-actions";

vi.mock("../actions/travel", () => ({
  markAppointmentEnRouteAction: vi.fn().mockResolvedValue({
    ok: true,
    data: { enRouteNotifiedAt: "2026-12-15T13:45:00.000Z" },
  }),
}));

afterEach(cleanup);

describe("FieldQuickActions", () => {
  it("renders nothing when neither address nor phone is present", () => {
    const { container } = render(
      <FieldQuickActions
        appointmentId="00000000-0000-4000-8000-000000000001"
        businessName="Maison Alma"
        clientDisplayName="Camille"
        clientPhone={null}
        serviceName="Pose complète"
        dateLabel="mardi 15 décembre"
        startTimeLabel="14:00"
        status="confirmed"
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("renders GPS link, arrival window, access notes, and 0€ 1-tap En route / Reminder links", () => {
    render(
      <FieldQuickActions
        appointmentId="00000000-0000-4000-8000-000000000001"
        businessName="Toutou Mobile"
        clientDisplayName="Marc Dupont"
        clientPhone="06 12 34 56 78"
        serviceName="Toilettage complet"
        dateLabel="mardi 15 décembre"
        startTimeLabel="14:00"
        serviceAddress="12 Rue de la Paix, 35000 Rennes"
        accessNotes="Portail bleu, stationnement devant le garage"
        arrivalWindowMinutes={30}
        etaMinutes={15}
        status="confirmed"
      />,
    );

    expect(screen.getByText("12 Rue de la Paix, 35000 Rennes")).toBeTruthy();
    expect(screen.getByText(/14h00 – 14h30/)).toBeTruthy();
    expect(screen.getByText(/Portail bleu/)).toBeTruthy();

    const mapsLink = screen.getByRole("link", {
      name: /Ouvrir l’itinéraire GPS/i,
    });
    expect(mapsLink.getAttribute("href")).toContain(
      "https://www.google.com/maps/dir/?api=1&destination=",
    );

    const enRouteWa = screen.getByRole("link", {
      name: /En route ~15 min \(WhatsApp\)/i,
    });
    expect(enRouteWa.getAttribute("href")).toContain(
      "https://wa.me/33612345678?text=",
    );

    const reminderSms = screen.getByRole("link", { name: /Rappel SMS/i });
    expect(reminderSms.getAttribute("href")).toContain(
      "sms:+33612345678?body=",
    );
  });
});
