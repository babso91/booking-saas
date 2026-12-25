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
  const [stuck, onItsWay, waiting] = list
    .getAllByRole("button")
    .filter((button) => button.hasAttribute("aria-expanded"));
  expect(stuck!.textContent).toMatch(/Inès Faure.*Bloqué, à toi de voir.*65/);
  // The sum that goes back, not the one that was paid.
  expect(onItsWay!.textContent).toMatch(/Hugo Lambert.*Part tout seul.*14,25/);
  // Given back by hand meanwhile, it would be paid twice.
  expect(waiting!.textContent).toMatch(/Samir Colin.*Attend ton solde Stripe/);
  expect(list.getByText(/Ne la rends surtout pas à la main/)).toBeTruthy();
  fireEvent.click(stuck!);
  expect(stuck!.getAttribute("aria-expanded")).toBe("true");
  expect(
    list.getAllByRole("link", { name: /Mes paiements en ligne/ }),
  ).toHaveLength(2);
});

it("someone who paid as the slot went is not shown a visit, but how to reach them", () => {
  show(sampleRefunds.filter((item) => item.appointmentId === null));
  const list = within(screen.getByRole("region", { name: "Remboursements" }));
  expect(list.getByText(/n’a pas de rendez-vous/)).toBeTruthy();
  expect(
    list.getByRole("link", { name: "awa@example.com" }).getAttribute("href"),
  ).toBe("mailto:awa@example.com");
  expect(list.queryByRole("link", { name: "Voir le rendez-vous" })).toBeNull();
});

it("a refund handed over in cash is asked twice, then leaves the list and the total", async () => {
  show(sampleRefunds);
  fireEvent.click(
    within(screen.getByRole("region", { name: "Remboursements" })).getByRole(
      "button",
      { name: "Rendu en espèces" },
    ),
  );
  const ask = within(
    await screen.findByRole("dialog", { name: /rendu 65.*en espèces/ }),
  );
  expect(ask.getByText(/pas déjà partie/)).toBeTruthy();
  fireEvent.click(ask.getByRole("button", { name: "Oui, c’est réglé" }));
  expect(await screen.findByText(/Noté : 65.*rendus en espèces/)).toBeTruthy();
  expect(
    screen.queryByRole("button", { name: /Inès Faure.*Bloqué, à toi de voir/ }),
  ).toBeNull();
  expect(screen.getByText("Remboursement · en espèces")).toBeTruthy();
});

it("a stuck refund asked again leaves with the others, and the total stays", async () => {
  show(sampleRefunds);
  const list = within(screen.getByRole("region", { name: "Remboursements" }));
  fireEvent.click(list.getByRole("button", { name: "Relancer" }));
  expect(await screen.findByText(/Remboursement relancé/)).toBeTruthy();
  expect(
    list.getByRole("button", { name: /Inès Faure.*Part tout seul/ }),
  ).toBeTruthy();
  expect(list.queryByRole("button", { name: "Relancer" })).toBeNull();
});

it("a late cancellation told by phone waits for the pro, on its own", async () => {
  show([]);
  const fees = within(
    screen.getByRole("region", { name: "Frais d’absence ou d’annulation" }),
  );
  expect(
    fees.getByRole("button", { name: /Paul Carlier.*Annulation tardive.*25/ }),
  ).toBeTruthy();
  fireEvent.click(fees.getByRole("button", { name: /Prélever 25/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Prélever" }));
  expect(await fees.findByText(/Demandé à Stripe/)).toBeTruthy();
  // The other one is still hers to ask.
  expect(fees.getByRole("button", { name: /Prélever 20/ })).toBeTruthy();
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
