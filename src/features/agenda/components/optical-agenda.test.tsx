// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DateJump } from "./date-jump";
import { AgendaDayStrip } from "./agenda-day-strip";
import {
  defaultFinish,
  readFinish,
  finishKey,
} from "@/features/appearance/finish";
import { FinishProvider } from "@/features/appearance/components/finish-provider";
import { Crystal, CrystalProvider } from "@/features/appearance/optics/crystal";
import { OpticalSettings } from "@/features/appearance/components/optical-settings";

vi.mock("@/features/appearance/server/save-finish", () => ({
  saveFinish: vi.fn(),
}));
vi.mock("@/components/liquid-glass/glass-date-reel", () => ({
  default: ({
    onValueChange,
    mode,
  }: {
    onValueChange: (s: string) => void;
    mode: string;
  }) => (
    <button
      onClick={() =>
        onValueChange(mode === "date" ? "2027-01-01" : "2027-01-01T10:35")
      }
    >
      Tourner
    </button>
  ),
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("moves to the next year only after confirmation", async () => {
  const apply = vi.fn();
  render(<DateJump date="2026-12-31" onApply={apply} />);
  fireEvent.click(screen.getByText("Aller à une date"));
  fireEvent.click(await screen.findByText("Tourner"));
  expect(apply).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Afficher la date"));
  expect(apply).toHaveBeenCalledWith("2027-01-01", "");
});
it("keeps local time and discards cancelled edits", async () => {
  const apply = vi.fn();
  render(<DateJump date="2026-12-31" time="16:00" onApply={apply} />);
  const start = screen.getByText("Régler la date et l’heure");
  fireEvent.click(start);
  fireEvent.click(await screen.findByText("Tourner"));
  fireEvent.keyDown(document, { key: "Escape" });
  expect(apply).not.toHaveBeenCalled();
  fireEvent.click(start);
  fireEvent.click(await screen.findByText("Tourner"));
  fireEvent.click(screen.getByText("Utiliser cet horaire"));
  expect(apply).toHaveBeenCalledWith("2027-01-01", "10:35");
});
it("keeps week navigation by default and offers dates across month boundaries", () => {
  const apply = vi.fn();
  render(
    <FinishProvider>
      <OpticalSettings />
      <AgendaDayStrip
        anchor="2026-12-31"
        today={null}
        style="studio"
        onSelect={apply}
      />
    </FinishProvider>,
  );
  expect(document.querySelectorAll(".agenda-days button")).toHaveLength(7);
  fireEvent.change(screen.getByLabelText("Jours dans l’agenda"), {
    target: { value: "reel" },
  });
  const days = document.querySelectorAll(".agenda-days button");
  expect(days).toHaveLength(29);
  expect(days[14]?.getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(days[15]!);
  expect(apply).toHaveBeenCalledWith("2027-01-01");
});
it("rejects malformed or out-of-range optical preferences independently", () => {
  const prefs = readFinish(
    {
      [finishKey("a", "material")]: "tinted",
      [finishKey("a", "bend")]: 30,
      [finishKey("a", "glassColor")]: "url(invalid)",
      [finishKey("b", "quality")]: "high",
    },
    "a",
  );
  expect(prefs).toEqual({ ...defaultFinish, material: "tinted" });
});
it("does not mount the engine in eco, reduced motion or outside Glass", () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.stubGlobal("IntersectionObserver", class {});
  vi.stubGlobal("WebGL2RenderingContext", class {});
  const view = render(
    <CrystalProvider finish={defaultFinish}>
      <Crystal />
    </CrystalProvider>,
  );
  expect(document.querySelector("[data-crystal]")).toBeNull();
  view.rerender(
    <CrystalProvider finish={{ ...defaultFinish, quality: "eco" }}>
      <Crystal />
    </CrystalProvider>,
  );
  expect(document.querySelector("[data-crystal]")).toBeNull();
  view.rerender(<Crystal />);
  expect(document.querySelector("[data-crystal]")).toBeNull();
});
