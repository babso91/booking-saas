// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BookingMode, OWN_VISIT_HASH, OwnVisitNotice } from "./booking-mode";

afterEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("simulated or real, never mistaken (Higani 43)", () => {
  it("a simulation says so; a client's own visit says nothing", () => {
    const { rerender } = render(<BookingMode simulated />);
    expect(screen.getByText("Simulation · Rien n’est réservé")).toBeTruthy();
    rerender(<BookingMode simulated={false} />);
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("opened from her studio, her real page says it is real; its address stays her clients'", () => {
    window.history.replaceState(
      null,
      "",
      `/b/mila?prestation=x${OWN_VISIT_HASH}`,
    );
    render(
      <>
        <OwnVisitNotice />
        <BookingMode simulated={false} />
      </>,
    );
    expect(
      screen.getByText(/une réservation faite ici est réelle/),
    ).toBeTruthy();
    expect(screen.getByText("Site publié · Réservation réelle")).toBeTruthy();
    expect(window.location.href).toMatch(/\/b\/mila\?prestation=x$/);
  });

  it("a simulation in that same tab is still a simulation", () => {
    window.sessionStorage.setItem("higani:own-visit", "1");
    render(<BookingMode simulated />);
    expect(screen.getByText("Simulation · Rien n’est réservé")).toBeTruthy();
    expect(screen.queryByText(/réelle/)).toBeNull();
  });

  it("from that tab, « Revenir au Studio » closes it when it can, else opens her Studio", () => {
    const close = vi.spyOn(window, "close").mockImplementation(() => {});
    window.sessionStorage.setItem("higani:own-visit", "1");
    render(<OwnVisitNotice />);
    const back = screen.getByRole("link", { name: "Revenir au Studio" });
    expect(back.getAttribute("href")).toBe("/app/site");
    fireEvent.click(back);
    expect(close).toHaveBeenCalled();
    close.mockRestore();
  });

  it("without the mark, nothing: her clients never see it", () => {
    render(<OwnVisitNotice />);
    expect(screen.queryByRole("note")).toBeNull();
  });
});
