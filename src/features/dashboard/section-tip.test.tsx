// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { readSeen, SectionTip, shouldShow } from "./section-tip";

afterEach(() => localStorage.clear());

describe("one tip per room, once", () => {
  it("reads what she has seen, and survives a broken value", () => {
    expect(readSeen(null)).toEqual({ seen: [], off: false });
    expect(readSeen("{oops")).toEqual({ seen: [], off: false });
    expect(shouldShow(null, "agenda")).toBe(true);
    expect(shouldShow('{"seen":["agenda"]}', "agenda")).toBe(false);
    expect(shouldShow('{"seen":[],"off":true}', "clients")).toBe(false);
    expect(shouldShow(null, "subscription")).toBe(false);
  });

  it("« Compris » closes this room's tip for good, the next room still explains itself", async () => {
    const { rerender } = render(<SectionTip section="agenda" />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Compris" }),
    );
    await waitFor(() => expect(screen.queryByText("Ton agenda")).toBeNull());
    rerender(<SectionTip section="clients" />);
    expect(await screen.findByText("Ta clientèle")).toBeTruthy();
    expect(screen.getByText(/Retrouve tes clients/)).toBeTruthy();
    rerender(<SectionTip section="agenda" />);
    await waitFor(() => expect(screen.queryByText("Ton agenda")).toBeNull());
  });

  it("« Ne plus afficher » silences every room", async () => {
    const { rerender } = render(<SectionTip section="hours" />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Ne plus afficher" }),
    );
    rerender(<SectionTip section="loyalty" />);
    await waitFor(() => expect(screen.queryByText("Fidélité")).toBeNull());
  });
});
