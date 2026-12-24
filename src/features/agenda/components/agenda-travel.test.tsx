// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type {
  AgendaAppointmentDto,
  AgendaDto,
} from "@/features/agenda/data/agenda";
import { StudioDayFlow } from "@/features/dashboard/agenda/studio-day-flow";

import { AppointmentDetails } from "./appointment-details";
import { TimeGrid } from "./time-grid";

const getTravelDetailsSpy = vi.fn().mockResolvedValue({
  ok: true,
  data: {
    clientPhone: "06 12 34 56 78",
    serviceAddress: "14 Rue de Nemours, 35000 Rennes",
    accessNotes: "Interphone Martin, 3e étage",
    arrivalWindowMinutes: 30,
    travelFeeCents: 1000,
    enRouteNotifiedAt: null,
  },
});

vi.mock("@/features/travel-zones/actions/travel", () => ({
  getAppointmentTravelDetailsAction: (...args: unknown[]) =>
    getTravelDetailsSpy(...args),
  markAppointmentEnRouteAction: vi.fn().mockResolvedValue({
    ok: true,
    data: { enRouteNotifiedAt: "2026-12-17T13:45:00.000Z" },
  }),
}));

vi.mock("@/features/agenda/actions/agenda", () => ({
  cancelAppointmentAction: vi.fn(),
  setAppointmentStatusAction: vi.fn(),
  getAppointmentHistoryAction: vi
    .fn()
    .mockResolvedValue({ ok: true, data: [] }),
}));

afterEach(() => {
  cleanup();
  getTravelDetailsSpy.mockClear();
});

const HOME_APPOINTMENT: AgendaAppointmentDto = {
  id: "10000000-0000-4000-8000-000000000001",
  version: 1,
  status: "confirmed",
  startsAt: "2026-12-17T13:00:00.000Z",
  endsAt: "2026-12-17T14:00:00.000Z",
  localStartsAt: "2026-12-17T14:00",
  localEndsAt: "2026-12-17T15:00",
  durationMinutes: 60,
  startOccurrence: null,
  bufferMinutes: 0,
  priceCents: 6500,
  currency: "EUR",
  options: [],
  service: { id: "s-1", name: "Pose complète" },
  client: { id: "c-1", displayName: "Camille Laurent" },
  internalNotes: null,
  cancellationReason: null,
  source: "public",
  travel: {
    address: "14 Rue de Nemours, 35000 Rennes",
    postalCode: "35000",
    city: "Rennes",
    accessNotes: "Interphone Martin, 3e étage",
    arrivalWindowMinutes: 30,
    travelFeeCents: 1000,
    enRouteNotifiedAt: null,
  },
  createdAt: "2026-12-16T10:00:00.000Z",
  updatedAt: "2026-12-16T10:00:00.000Z",
};

const STUDIO_APPOINTMENT: AgendaAppointmentDto = {
  ...HOME_APPOINTMENT,
  id: "10000000-0000-4000-8000-000000000002",
  startsAt: "2026-12-17T09:00:00.000Z",
  endsAt: "2026-12-17T10:00:00.000Z",
  localStartsAt: "2026-12-17T10:00",
  localEndsAt: "2026-12-17T11:00",
  client: { id: "c-2", displayName: "Léa Moreau" },
  travel: null,
};

const SAMPLE_AGENDA: AgendaDto = {
  timezone: "Europe/Paris",
  today: "2026-12-17",
  offsets: [
    {
      startsAt: "2026-12-16T23:00:00.000Z",
      endsAt: "2026-12-17T23:00:00.000Z",
      offsetSeconds: 3600,
    },
  ],
  range: {
    startDate: "2026-12-17",
    endDate: "2026-12-17",
    startsAt: "2026-12-16T23:00:00.000Z",
    endsAt: "2026-12-17T23:00:00.000Z",
  },
  appointments: [STUDIO_APPOINTMENT, HOME_APPOINTMENT],
  blocks: [],
  workingHours: {
    weekly: [],
    days: [
      {
        date: "2026-12-17",
        weekday: 4,
        startsAt: "2026-12-16T23:00:00.000Z",
        endsAt: "2026-12-17T23:00:00.000Z",
        openRanges: [
          {
            startsAt: "2026-12-17T08:00:00.000Z",
            endsAt: "2026-12-17T18:00:00.000Z",
            localStartsAt: "2026-12-17T09:00",
            localEndsAt: "2026-12-17T19:00",
          },
        ],
      },
    ],
  },
  travelEnabled: true,
};

describe("LOT 4 — Agenda & AppointmentDetails at-home display", () => {
  it("shows 'À domicile · Rennes' at a glance in TimeGrid only for home appointments", () => {
    render(
      <TimeGrid
        days={["2026-12-17"]}
        data={SAMPLE_AGENDA}
        today="2026-12-17"
        nowMs={null}
        hourHeight={64}
        onOpenAppointment={vi.fn()}
        onOpenBlock={vi.fn()}
        onCreateAt={vi.fn()}
      />,
    );

    expect(screen.getAllByText("À domicile · Rennes")).toHaveLength(1);
    expect(screen.getByText("Léa Moreau")).toBeTruthy();
  });

  it("shows 'À domicile · Rennes' at a glance in StudioDayFlow", () => {
    render(
      <StudioDayFlow
        data={SAMPLE_AGENDA}
        date="2026-12-17"
        nowMs={null}
        onOpenAppointment={vi.fn()}
        onOpenBlock={vi.fn()}
        onCreateAt={vi.fn()}
      />,
    );

    expect(screen.getByText("À domicile · Rennes")).toBeTruthy();
  });

  it("shows travel fee, arrival window, access notes and GPS link in AppointmentDetails for a home appointment", () => {
    render(
      <AppointmentDetails
        appointment={HOME_APPOINTMENT}
        zone={null}
        businessName="Maison Alma"
        travelEnabled
        onEdit={vi.fn()}
        onUpdated={vi.fn()}
        onRefresh={async () => null}
        onRepeated={vi.fn()}
      />,
    );

    expect(screen.getByText(/\+\s*10(?:,00)?\s*€ de déplacement/)).toBeTruthy();
    expect(screen.getByText("14 Rue de Nemours, 35000 Rennes")).toBeTruthy();
    expect(screen.getByText(/14h00 – 14h30/)).toBeTruthy();
    expect(screen.getByText(/Interphone Martin, 3e étage/)).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Ouvrir l’itinéraire GPS/i }),
    ).toBeTruthy();
  });

  it("hides travel card and does not call getAppointmentTravelDetailsAction for an in-studio appointment", () => {
    render(
      <AppointmentDetails
        appointment={STUDIO_APPOINTMENT}
        zone={null}
        businessName="Maison Alma"
        travelEnabled={false}
        onEdit={vi.fn()}
        onUpdated={vi.fn()}
        onRefresh={async () => null}
        onRepeated={vi.fn()}
      />,
    );

    expect(screen.queryByText(/Déplacement à domicile/i)).toBeNull();
    expect(screen.queryByRole("link", { name: /En route/i })).toBeNull();
    expect(getTravelDetailsSpy).not.toHaveBeenCalled();
  });
});
