// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { IcalFeedPanel } from "./ical-feed-panel";

const rotateSpy = vi.fn().mockResolvedValue({
  ok: true,
  data: {
    rawToken: "a".repeat(64),
    rotatedAt: "2026-12-13T00:00:00.000Z",
  },
});

const revokeSpy = vi.fn().mockResolvedValue({
  ok: true,
  data: { enabled: false },
});

vi.mock("../actions/ical", () => ({
  rotateIcalFeedAction: () => rotateSpy(),
  revokeIcalFeedAction: () => revokeSpy(),
}));

afterEach(() => {
  cleanup();
  rotateSpy.mockClear();
  revokeSpy.mockClear();
});

describe("IcalFeedPanel", () => {
  it("generates a private webcal/https link and revokes it cleanly", async () => {
    render(
      <IcalFeedPanel
        initialStatus={{ enabled: false, rotatedAt: null, lastFetchedAt: null }}
        baseUrl="https://app.higani.com"
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Activer le lien iCal/i }),
    );

    expect(await screen.findByText(/Nouveau lien privé prêt/i)).toBeTruthy();
    const appleLink = screen.getByRole("link", {
      name: /Ouvrir dans Apple Calendrier/i,
    });
    expect(appleLink.getAttribute("href")).toBe(
      `webcal://app.higani.com/api/calendar/ical/${"a".repeat(64)}.ics`,
    );

    fireEvent.click(screen.getByRole("button", { name: /Révoquer/i }));
    expect(await screen.findByText(/Statut : Désactivé/i)).toBeTruthy();
  });
});
