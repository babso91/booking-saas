// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { HiganiLiquidGlassShowcase } from "./higani-glass-showcase";

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

describe("HiganiLiquidGlassShowcase (CSS fallback without WebGL2)", () => {
  it("renders cleanly without WebGL2, switches universes and rooms", () => {
    render(<HiganiLiquidGlassShowcase />);

    expect(screen.getByText("Higani · Mode Glace")).toBeTruthy();
    expect(screen.getByText(/Prochain rendez-vous/)).toBeTruthy();

    fireEvent.click(screen.getByRole("radio", { name: "Agenda" }));
    expect(screen.getByText(/Agenda du jour · Vue Glace/)).toBeTruthy();

    fireEvent.click(screen.getByRole("radio", { name: "Modules" }));
    expect(screen.getByText(/Modules actifs · Contrôles iOS 26/)).toBeTruthy();
  });
});
