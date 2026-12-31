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

const listSpy = vi.fn();

vi.mock("../actions/requests", () => ({
  listBookingRequestsAction: () => listSpy(),
  approveBookingRequestAction: (...args: unknown[]) => approveSpy(...args),
  declineBookingRequestAction: (...args: unknown[]) => declineSpy(...args),
}));

afterEach(() => {
  cleanup();
  approveSpy.mockClear();
  declineSpy.mockClear();
  listSpy.mockReset();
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

const NOW = Date.parse("2026-12-18T14:00:00.000Z");
const show = (requests = [SAMPLE_REQUEST]) => {
  listSpy.mockResolvedValue({ ok: true, data: requests });
  render(
    <RequestsInbox
      initialRequests={requests}
      timezone="Europe/Paris"
      now={NOW}
    />,
  );
};
const button = (name: string) => screen.getByRole("button", { name });

describe("RequestsInbox", () => {
  it("one tap accepts what was asked, at the price announced", async () => {
    show();
    expect(screen.getByText(/Avant-bras interne 15 cm/)).toBeTruthy();
    expect(screen.getByText(/Encore 23 h/)).toBeTruthy();
    listSpy.mockResolvedValue({
      ok: true,
      data: [{ ...SAMPLE_REQUEST, status: "approved" }],
    });
    fireEvent.click(button("Accepter"));
    expect(await screen.findByText(/C’est oui pour Théo Martin/)).toBeTruthy();
    expect(approveSpy).toHaveBeenCalledWith({
      bookingRequestId: SAMPLE_REQUEST.id,
      durationMinutes: 120,
      priceCents: 25000,
      proResponseNote: undefined,
    });
    expect(await screen.findByText("Acceptée")).toBeTruthy();
  });

  it("the price can go down, never above what was announced", async () => {
    show();
    fireEvent.click(button("Baisser le prix ou changer la durée"));
    const price = screen.getByLabelText(/Prix/);
    fireEvent.change(price, { target: { value: "400" } });
    expect(screen.getByText(/c’est le prix annoncé/)).toBeTruthy();
    expect(button("Accepter")).toHaveProperty("disabled", true);
    fireEvent.change(price, { target: { value: "200" } });
    fireEvent.change(screen.getByLabelText(/Durée/), {
      target: { value: "180" },
    });
    fireEvent.click(button("Accepter"));
    await screen.findByText(/C’est oui/);
    expect(approveSpy).toHaveBeenCalledWith(
      expect.objectContaining({ durationMinutes: 180, priceCents: 20000 }),
    );
  });

  it("says no with a word of its own, which is sent", async () => {
    show();
    fireEvent.click(button("Refuser"));
    expect(declineSpy).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Un mot pour Théo/), {
      target: { value: "Pas ce style." },
    });
    fireEvent.click(button("Refuser la demande"));
    expect(await screen.findByText(/C’est non pour Théo Martin/)).toBeTruthy();
    expect(declineSpy).toHaveBeenCalledWith({
      bookingRequestId: SAMPLE_REQUEST.id,
      reason: "Pas ce style.",
    });
  });

  it("past its hour, a request can no longer be answered", () => {
    show([{ ...SAMPLE_REQUEST, expiresAt: "2026-12-18T13:59:00.000Z" }]);
    expect(screen.queryByRole("button", { name: "Accepter" })).toBeNull();
    expect(screen.getByText("Sans réponse")).toBeTruthy();
  });

  it("a refused answer is explained and the list is read again", async () => {
    show();
    approveSpy.mockResolvedValueOnce({
      ok: false,
      error: { code: "booking_request_already_decided", message: "" },
    });
    fireEvent.click(button("Accepter"));
    expect(await screen.findByText("Déjà répondu")).toBeTruthy();
    expect(listSpy).toHaveBeenCalled();
  });
});
