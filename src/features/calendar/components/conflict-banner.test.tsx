// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it } from "vitest";

import { ConflictBanner } from "./conflict-banner";

beforeEach(() => localStorage.clear());

it("stays hidden once seen, and comes back for a new overlap", () => {
  const { rerender } = render(<ConflictBanner appointmentIds={["a", "b"]} />);
  expect(screen.getByText(/2 rendez-vous chevauchent/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "C’est vu" }));
  expect(screen.queryByRole("status")).toBeNull();
  // One of them was moved: nothing new to say.
  rerender(<ConflictBanner appointmentIds={["b"]} />);
  expect(screen.queryByRole("status")).toBeNull();
  rerender(<ConflictBanner appointmentIds={["b", "c"]} />);
  expect(screen.getByRole("status")).toBeTruthy();
});

it("shows nothing without an overlap", () => {
  render(<ConflictBanner appointmentIds={[]} />);
  expect(screen.queryByRole("status")).toBeNull();
});
