// @vitest-environment jsdom
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  PaymentSettingsContext,
  type PaymentSettingsActions,
} from "@/features/client-payments/payment-settings-actions";
import type { PaymentSettings } from "@/features/client-payments/settings";

import { PaymentsRoom } from "./payments-room";

const settings: PaymentSettings = {
  status: "ready",
  currency: "EUR",
  cancelLeadMinutes: 1440,
  services: [
    { id: "s1", name: "Pose", priceCents: 8000, rule: { mode: "none" } },
    { id: "s2", name: "Dépose", priceCents: 3000, rule: { mode: "none" } },
    { id: "s3", name: "Conseil", priceCents: 0, rule: { mode: "none" } },
  ],
};

function room() {
  const all = vi.fn(async () => ({
    ok: true as const,
    data: { applied: 2, skipped: ["s3"] },
  }));
  const one = vi.fn(async (input: unknown) => ({
    ok: true as const,
    data: (input as { rule: { mode: "none" } }).rule,
  }));
  render(
    <PaymentSettingsContext
      value={
        {
          savePaymentRuleAction: one,
          savePaymentRuleForAllAction: all,
        } as unknown as PaymentSettingsActions
      }
    >
      <PaymentsRoom initial={settings} businessName="Studio Mila" />
    </PaymentSettingsContext>,
  );
  fireEvent.click(screen.getByRole("button", { name: /^Pose/ }));
  return { all, one, sheet: within(screen.getByRole("dialog")) };
}

it("without a Stripe key on the server: says soon, asks nothing of her", () => {
  render(
    <PaymentSettingsContext value={{} as PaymentSettingsActions}>
      <PaymentsRoom
        initial={{ ...settings, status: "soon" }}
        businessName="Studio Mila"
        back="return"
      />
    </PaymentSettingsContext>,
  );
  expect(screen.getByText(/arrive bientôt/)).toBeTruthy();
  expect(screen.queryAllByRole("button")).toEqual([]);
  expect(screen.queryByText(/Changer une règle/)).toBeNull();
});

describe("one rule for every service", () => {
  it("shows what each will ask, and names the one left as it was", async () => {
    const { all, one, sheet } = room();
    fireEvent.click(sheet.getByRole("radio", { name: /Un acompte/ }));
    fireEvent.click(sheet.getByRole("switch", { name: /Le reste/ }));
    fireEvent.click(sheet.getByRole("radio", { name: "Mes 3 prestations" }));
    const list = within(
      sheet.getByRole("list", { name: "Ce que chaque prestation demandera" }),
    );
    expect(list.getByText(/Acompte · 24/)).toBeTruthy();
    expect(list.getByText(/Acompte · 9/)).toBeTruthy();
    expect(list.getByText(/Ne change pas/)).toBeTruthy();

    fireEvent.click(
      sheet.getByRole("button", { name: "Appliquer à 2 prestations" }),
    );
    expect(await screen.findByText(/« Conseil » garde la sienne/)).toBeTruthy();
    expect(all).toHaveBeenCalledWith({
      rule: {
        mode: "deposit",
        label: "acompte",
        balanceOnline: true,
        keepOnTime: 100,
        unit: "percent",
        value: 30,
      },
    });
    expect(one).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: /^Dépose.*Acompte/ }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Conseil.*Rien/ })).toBeTruthy();
  });

  it("the whole price asks what is kept too late, and guesses nothing", async () => {
    const { one, sheet } = room();
    fireEvent.click(sheet.getByRole("radio", { name: /Tout le prix/ }));
    const kept = sheet.getByRole("slider", { name: /trop tard, ou absence/ });
    expect(kept.getAttribute("aria-valuetext")).toBe("Pas encore choisi");
    fireEvent.click(sheet.getByRole("button", { name: "Enregistrer" }));
    expect(sheet.getByRole("alert").textContent).toMatch(/ce que tu gardes/);
    expect(document.activeElement).toBe(kept);
    expect(one).not.toHaveBeenCalled();

    fireEvent.change(kept, { target: { value: "30" } });
    expect(kept.getAttribute("aria-valuetext")).toMatch(
      /^Tu gardes 24.*tu rends 56/,
    );
    // What her customer will read, in the same words.
    expect(sheet.getByText(/^Vous annulez au moins 24 h avant/)).toBeTruthy();
    fireEvent.click(sheet.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() =>
      expect(one).toHaveBeenCalledWith({
        serviceId: "s1",
        rule: expect.objectContaining({ label: "total", keepLate: 30 }),
      }),
    );
  });
});
