// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { PlanPreview } from "../fixtures/plan-preview";

vi.mock("@/features/platform-billing/actions", () => ({}));

const chooseSignature = () =>
  fireEvent.click(screen.getByRole("button", { name: /Choisir Signature/ }));

it("paid during the trial: nothing today, and it says so before her card", async () => {
  render(<PlanPreview daysLeft={9} paid={false} />);
  expect(screen.getByText(/rien n’est prélevé avant le/)).toBeTruthy();
  chooseSignature();
  expect(
    await screen.findByRole("button", { name: "Enregistrer ma carte" }),
  ).toBeTruthy();
  expect(screen.getByText(/Rien n’est prélevé avant la fin/)).toBeTruthy();
});

it("in its last two days: charged at once, said before the button", async () => {
  render(<PlanPreview daysLeft={1} paid={false} />);
  expect(screen.getByText(/tu paies aujourd’hui/)).toBeTruthy();
  chooseSignature();
  expect(await screen.findByRole("button", { name: /Payer 49/ })).toBeTruthy();
  expect(screen.getByText(/ta période commence tout de suite/)).toBeTruthy();
});

it("once stopped, offers to open the page again", () => {
  render(<PlanPreview daysLeft={0} paid={false} />);
  expect(screen.getByRole("heading", { name: "Rouvre ta page" })).toBeTruthy();
});

it("the receipt of a card given during the trial never says she paid", async () => {
  render(<PlanPreview daysLeft={9} paid />);
  const total = (await screen.findByText("TOTAL PAYÉ")).parentElement!;
  expect(total.textContent).toMatch(/TOTAL PAYÉ0\s?€/);
  expect(
    await screen.findByText(/Rien n’est prélevé aujourd’hui/, undefined, {
      timeout: 4000,
    }),
  ).toBeTruthy();
});

it("before Stripe is connected: the offers can be read, nothing can be chosen", () => {
  render(<PlanPreview daysLeft={9} paid={false} soon />);
  expect(screen.getByText(/ouvrent bientôt/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Choisir/ })).toBeNull();
  for (const name of [/^Core/, /^Signature/])
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name }).disabled,
    ).toBe(true);
});
