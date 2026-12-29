// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { WaitlistConfirmClient } from "./waitlist-confirm-client";
import { WaitlistOfferClient } from "./waitlist-offer-client";

// The two links of the e-mails, on the routes' real answers ({ data }).
const offer = {
  id: "50000000-0000-4000-8000-000000000001",
  version: 1,
  state: "offered",
  serviceName: "Révision",
  startsAt: "2027-01-05T09:00:00.000Z",
  timezone: "America/New_York",
  businessName: "Atelier Nord",
  priceCents: 5000,
  durationMinutes: 60,
  currency: "EUR",
  quoteRevision: "a".repeat(32),
};
const answer = (data: unknown) =>
  Promise.resolve(new Response(JSON.stringify({ data })));

beforeEach(() => {
  window.location.hash = `#t=${"b".repeat(64)}`;
});
afterEach(cleanup);

it("confirming says until when the request runs", async () => {
  globalThis.fetch = vi.fn(() =>
    answer({ id: "1", state: "active", activeUntil: "2027-01-12T11:00:00Z" }),
  ) as typeof fetch;
  render(<WaitlistConfirmClient />);
  expect(await screen.findByText(/12 janvier/)).toBeTruthy();
});

it("an offer shows its time on the business's clock, then is booked", async () => {
  const calls = vi.fn((url: RequestInfo | URL) =>
    answer(
      String(url).endsWith("/claim") ? { ...offer, state: "booked" } : offer,
    ),
  );
  globalThis.fetch = calls as unknown as typeof fetch;
  render(<WaitlistOfferClient offerId={offer.id} />);
  expect(await screen.findByText(/mardi 5 janvier.*04:00/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Réserver ce créneau/ }));
  expect(await screen.findByText(/C’est réservé/)).toBeTruthy();
});
