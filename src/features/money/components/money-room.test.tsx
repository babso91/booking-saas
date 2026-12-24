// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";

import {
  sampleMoney,
  sampleRefunds,
} from "@/features/dashboard/fixtures/sample-money";

import { MoneyActionsContext } from "../money-actions";
import { MoneyRoom } from "./money-room";

const show = (refunds: typeof sampleRefunds | null) => {
  const money = sampleMoney();
  render(
    <MoneyActionsContext value={money.actions}>
      <MoneyRoom
        initial={money.book()}
        refunds={refunds}
        timezone="Europe/Paris"
      />
    </MoneyActionsContext>,
  );
};

it("a stuck refund comes first, and says what is left to do", () => {
  show(sampleRefunds);
  const list = within(screen.getByRole("region", { name: "Remboursements" }));
  const [stuck, onItsWay] = list.getAllByRole("button");
  expect(stuck!.textContent).toMatch(/Inès Faure.*À rendre toi-même.*65/);
  // The sum that goes back, not the one that was paid.
  expect(onItsWay!.textContent).toMatch(/Hugo Lambert.*Part tout seul.*14,25/);
  fireEvent.click(stuck!);
  expect(stuck!.getAttribute("aria-expanded")).toBe("true");
  expect(
    list.getByRole("link", { name: /Mes paiements en ligne/ }),
  ).toBeTruthy();
});

it("refunds that could not be read are said, then read again", async () => {
  show(null);
  fireEvent.click(
    within(
      screen
        .getByText(/remboursements n’ont pas pu être lus/)
        .closest("[role=status]") as HTMLElement,
    ).getByRole("button", { name: "Réessayer" }),
  );
  expect(
    await screen.findByRole("region", { name: "Remboursements" }),
  ).toBeTruthy();
});
