// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { BookingRequestDto } from "../schemas/request";
import { RequestsInbox } from "./requests-inbox";

const approveSpy = vi.fn().mockResolvedValue({
  ok: true,
  data: {
    bookingRequestId: "11111111-1111-4111-8111-111111111111",
    appointmentId: "99999999-9999-4999-8999-999999999999",
    startsAt: "2026-12-20T13:00:00.000Z",
    endsAt: "2026-12-20T16:00:00.000Z",
    durationMinutes: 180,
    priceCents: 40000,
  },
});

const declineSpy = vi.fn().mockResolvedValue({
  ok: true,
  data: {
    bookingRequestId: "11111111-1111-4111-8111-111111111111",
    status: "declined",
  },
});

vi.mock("../actions/requests", () => ({
  approveBookingRequestAction: (...args: unknown[]) => approveSpy(...args),
  declineBookingRequestAction: (...args: unknown[]) => declineSpy(...args),
}));

afterEach(() => {
  cleanup();
  approveSpy.mockClear();
  declineSpy.mockClear();
});

const SAMPLE_REQUEST: BookingRequestDto = {
  id: "11111111-1111-4111-8111-111111111111",
  status: "pending",
  serviceId: "22222222-2222-4222-8222-222222222222",
  serviceName: "Projet tatouage sur-mesure",
  requestedStartsAt: "2026-12-20T13:00:00.000Z",
  requestedDurationMinutes: 120,
  requestedPriceCents: 25000,
  currency: "EUR",
  client: {
    firstName: "Théo",
    lastName: "Martin",
    displayName: "Théo Martin",
    email: "theo@example.com",
    phone: "06 12 34 56 78",
  },
  projectBrief: "Avant-bras interne 15 cm, motif botanique.",
  expiresAt: "2026-12-19T13:00:00.000Z",
  options: [],
  travel: null,
  approvedStartsAt: null,
  approvedDurationMinutes: null,
  approvedPriceCents: null,
  proResponseNote: null,
  declineReason: null,
  appointmentId: null,
  photos: [
    {
      id: "p1",
      storagePath: "b/r/p1.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 120_000,
      position: 0,
      signedUrl: "https://example.com/signed-p1.jpg",
    },
  ],
  createdAt: "2026-12-12T10:00:00.000Z",
};

describe("RequestsInbox", () => {
  it("approves a pending request with adjusted duration & price and moves it to Validées", async () => {
    render(
      <RequestsInbox
        initialRequests={[SAMPLE_REQUEST]}
        timezone="Europe/Paris"
      />,
    );

    expect(screen.getByText(/Avant-bras interne 15 cm/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Durée retenue/i), {
      target: { value: "180" },
    });
    fireEvent.change(screen.getByLabelText(/Tarif retenu/i), {
      target: { value: "400" },
    });
    fireEvent.change(screen.getByLabelText(/Note de validation/i), {
      target: { value: "Prévoir 3 h pour cette pièce." },
    });

    fireEvent.click(
      screen.getByRole("button", { name: /Valider et placer à l’agenda/i }),
    );

    expect(
      await screen.findByText(/Demande de Théo Martin validée/i),
    ).toBeTruthy();

    expect(approveSpy).toHaveBeenCalledWith({
      bookingRequestId: SAMPLE_REQUEST.id,
      durationMinutes: 180,
      priceCents: 40000,
      proResponseNote: "Prévoir 3 h pour cette pièce.",
    });
  });

  it("declines a pending request cleanly with reason", async () => {
    render(
      <RequestsInbox
        initialRequests={[SAMPLE_REQUEST]}
        timezone="Europe/Paris"
      />,
    );

    fireEvent.change(screen.getByLabelText(/Note de validation/i), {
      target: { value: "Indisponible pour ce style." },
    });

    fireEvent.click(screen.getByRole("button", { name: /^Refuser$/i }));

    expect(
      await screen.findByText(/Demande de Théo Martin refusée/i),
    ).toBeTruthy();
    expect(declineSpy).toHaveBeenCalledWith({
      bookingRequestId: SAMPLE_REQUEST.id,
      reason: "Indisponible pour ce style.",
    });
  });
});
