// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { setBookingPolicyAction } from "../actions";
import { BookingPolicyEditor } from "./booking-policy-editor";

vi.mock("../actions", () => ({ setBookingPolicyAction: vi.fn() }));
const save = vi.mocked(setBookingPolicyAction);
const businessId = "11111111-1111-4111-8111-111111111111";
const show = (cancel: number | null, move: number | null) => {
  render(
    <BookingPolicyEditor
      businessId={businessId}
      initial={{ cancellationLeadMinutes: cancel, rescheduleLeadMinutes: move }}
    />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Annuler ou déplacer en ligne" }),
  );
};
const choose = (name: string, value: string) =>
  fireEvent.change(screen.getByRole("combobox", { name }), {
    target: { value },
  });
const button = () =>
  screen.getByRole<HTMLButtonElement>("button", { name: "Enregistrer" });
beforeEach(() => save.mockReset());

it("opens only what was chosen, and keeps the other delay", async () => {
  save.mockResolvedValue({
    ok: true,
    data: { cancellationLeadMinutes: 60, rescheduleLeadMinutes: 1440 },
  });
  show(60, null);
  // A delay set another way stays readable and is not lost.
  expect(
    screen.getByRole<HTMLSelectElement>("combobox", { name: "Annuler seul" })
      .selectedOptions[0]!.textContent,
  ).toBe("Oui, jusqu’à 60 min avant");
  expect(button().disabled).toBe(true);
  choose("Déplacer seul", "1440");
  fireEvent.click(button());
  await screen.findByText("Enregistré pour les nouveaux rendez-vous.");
  expect(save).toHaveBeenCalledExactlyOnceWith({
    businessId,
    cancellationLeadMinutes: 60,
    rescheduleLeadMinutes: 1440,
  });
  expect(button().disabled).toBe(true);
});

it("warns when moving stays open longer than cancelling", () => {
  show(1440, 1440);
  expect(screen.queryByText(/quelqu’un pourrait repousser/)).toBeNull();
  choose("Déplacer seul", "0");
  expect(screen.getByText(/quelqu’un pourrait repousser/)).toBeTruthy();
});

it("keeps a failed setting editable and never claims it was saved", async () => {
  save.mockResolvedValue({
    ok: false,
    error: { code: "forbidden", message: "not shown" },
  });
  show(1440, null);
  choose("Annuler seul", "null");
  fireEvent.click(button());
  await screen.findByText(/Le réglage n’a pas pu être enregistré/);
  expect(
    screen.queryByText("Enregistré pour les nouveaux rendez-vous."),
  ).toBeNull();
  expect(button().disabled).toBe(false);
});
