// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { agenda, appointment } from "../../../../tests/support/agenda-fixtures";
import { AgendaView } from "./agenda-view";

const getAgendaMock = vi.fn();
const getTravelDetailsMock = vi.fn();

vi.mock("@/features/agenda/actions/agenda", () => ({
  getAgendaAction: (...args: unknown[]) => getAgendaMock(...args),
  getAgendaAppointmentAction: vi.fn(),
  getAgendaTodayAction: vi.fn(),
  listAgendaServicesAction: vi.fn(),
  searchAgendaClientsAction: vi.fn(),
  createAppointmentAction: vi.fn(),
  updateAppointmentAction: vi.fn(),
  setAppointmentStatusAction: vi.fn(),
  cancelAppointmentAction: vi.fn(),
  createBlockAction: vi.fn(),
  updateBlockAction: vi.fn(),
  deleteBlockAction: vi.fn(),
  getAppointmentHistoryAction: vi
    .fn()
    .mockResolvedValue({ ok: true, data: [] }),
}));

vi.mock("@/features/travel-zones/actions/travel", () => ({
  getAppointmentTravelDetailsAction: (...args: unknown[]) =>
    getTravelDetailsMock(...args),
  markAppointmentEnRouteAction: vi.fn().mockResolvedValue({
    ok: true,
    data: { enRouteNotifiedAt: "2026-10-21T08:45:00.000Z" },
  }),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(cleanup);

describe("AgendaView -> AppointmentDetails -> FieldQuickActions", () => {
  it("passes the real businessName all the way to the exact 'En route' message", async () => {
    const visit = appointment({
      local: "2026-10-21T10:00",
      client: { id: "c-1", displayName: "Camille Laurent" },
      service: { id: "s-1", name: "Rehaussement de cils" },
    });

    getAgendaMock.mockImplementation(
      ({ startDate, endDate }: { startDate: string; endDate: string }) =>
        Promise.resolve({
          ok: true,
          data: {
            ...agenda(startDate, endDate, { appointments: [visit] }),
            travelEnabled: true,
          },
        }),
    );

    getTravelDetailsMock.mockResolvedValue({
      ok: true,
      data: {
        clientPhone: "06 12 34 56 78",
        serviceAddress: "14 Rue de Nemours, 35000 Rennes",
        accessNotes: "Interphone Martin",
        arrivalWindowMinutes: 30,
        enRouteNotifiedAt: null,
      },
    });

    render(
      <AgendaView
        today="2026-10-21"
        businessName="Maison Alma"
        initialAppointmentId={visit.id}
      />,
    );

    const enRouteWa = await screen.findByRole("link", {
      name: /En route ~15 min \(WhatsApp\)/i,
    });

    const expectedMessage =
      "Bonjour Camille, c’est Maison Alma. Je suis en route pour votre rendez-vous (Rehaussement de cils), j’arrive dans environ 15 min.";

    expect(enRouteWa.getAttribute("href")).toBe(
      `https://wa.me/33612345678?text=${encodeURIComponent(expectedMessage)}`,
    );

    const enRouteSms = screen.getByRole("link", { name: /^SMS$/i });
    expect(enRouteSms.getAttribute("href")).toBe(
      `sms:+33612345678?body=${encodeURIComponent(expectedMessage)}`,
    );
  });

  it("never calls getAppointmentTravelDetailsAction or renders 'En route' when travelEnabled is false", async () => {
    const visit = appointment({
      local: "2026-10-21T10:00",
      client: { id: "c-1", displayName: "Camille Laurent" },
      service: { id: "s-1", name: "Rehaussement de cils" },
    });

    getAgendaMock.mockImplementation(
      ({ startDate, endDate }: { startDate: string; endDate: string }) =>
        Promise.resolve({
          ok: true,
          data: {
            ...agenda(startDate, endDate, { appointments: [visit] }),
            travelEnabled: false,
          },
        }),
    );

    render(
      <AgendaView
        today="2026-10-21"
        businessName="Maison Alma"
        initialAppointmentId={visit.id}
      />,
    );

    await screen.findByText("Voir sa fiche cliente");
    await waitFor(() => expect(getTravelDetailsMock).not.toHaveBeenCalled());
    expect(screen.queryByText(/En route/i)).toBeNull();
  });
});
