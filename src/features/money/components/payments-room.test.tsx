// @vitest-environment jsdom
import {
  act,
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

// jsdom does not lay anything out.
Element.prototype.scrollIntoView = () => {};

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
      <PaymentsRoom
        initial={settings}
        businessName="Studio Mila"
        email="pro@example.com"
      />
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
        email="pro@example.com"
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

it("opens Stripe's form in the page, then says where the account stands", async () => {
  const openForm = vi.fn<PaymentSettingsActions["openForm"]>(() => () => {});
  const connect = vi.fn(async () => ({
    ok: true as const,
    data: { opened: true, ready: false, needs: [] },
  }));
  render(
    <PaymentSettingsContext
      value={{ connect, openForm } as unknown as PaymentSettingsActions}
    >
      <PaymentsRoom
        initial={{ ...settings, status: "none" }}
        businessName="Studio Mila"
        email="pro@example.com"
      />
    </PaymentSettingsContext>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Activer avec Stripe" }));
  expect(screen.getByText(/notre partenaire Stripe/)).toBeTruthy();
  fireEvent.click(screen.getByRole("radio", { name: "En société" }));
  // Nothing is opened at Stripe before the pro says so.
  expect(openForm).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
  const form = openForm.mock.calls[0]![0];
  expect(form).toMatchObject({
    form: "onboarding",
    pro: { name: "Studio Mila", email: "pro@example.com", kind: "company" },
  });

  act(() => form.onExit());
  expect(
    await screen.findByText(/Stripe vérifie tes informations/),
  ).toBeTruthy();
  expect(connect).toHaveBeenCalledOnce();
  // Everything is sent: nothing is left to resume.
  expect(screen.getByText("Envoyé")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Reprendre" })).toBeNull();
});

it("asks Stripe again by itself while it checks", async () => {
  vi.useFakeTimers();
  try {
    const answer = (ready: boolean) => ({
      ok: true as const,
      data: { opened: true, ready, needs: [] },
    });
    const connect = vi
      .fn()
      .mockResolvedValueOnce(answer(false))
      .mockResolvedValueOnce(answer(true));
    render(
      <PaymentSettingsContext
        value={{ connect } as unknown as PaymentSettingsActions}
      >
        <PaymentsRoom
          initial={{ ...settings, status: "started" }}
          businessName="Studio Mila"
          email="pro@example.com"
        />
      </PaymentSettingsContext>,
    );
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.getByText("Envoyé")).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(4_000));
    expect(screen.getByText("Activé")).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(connect).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});

it("no list came: says so, and the button is back", () => {
  const openForm = vi.fn<PaymentSettingsActions["openForm"]>(() => () => {});
  render(
    <PaymentSettingsContext
      value={{ openForm } as unknown as PaymentSettingsActions}
    >
      <PaymentsRoom
        initial={settings}
        businessName="Studio Mila"
        email="pro@example.com"
      />
    </PaymentSettingsContext>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Voir mes paiements" }));
  const form = openForm.mock.calls[0]![0];
  expect(form.form).toBe("payments");
  expect(screen.queryByText(/en négatif/)).toBeNull();
  act(() => form.onOwing(true));
  expect(screen.getByText(/Ton solde est en négatif/)).toBeTruthy();
  act(() => form.onFail({ code: "booking_unavailable" }));
  expect(screen.getByText("Stripe ne répond pas")).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "Voir mes paiements" }),
  ).toBeTruthy();
});
