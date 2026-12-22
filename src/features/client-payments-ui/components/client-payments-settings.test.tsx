// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { getRuleMock, saveRuleMock } = vi.hoisted(() => ({
  getRuleMock: vi.fn(),
  saveRuleMock: vi.fn(),
}));

vi.mock("../actions", () => ({
  getServicePaymentRuleAction: (...args: unknown[]) => getRuleMock(...args),
  saveServicePaymentRuleAction: (...args: unknown[]) => saveRuleMock(...args),
}));

import { ClientPaymentsSettings } from "./client-payments-settings";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  getRuleMock.mockReset();
  saveRuleMock.mockReset();
});

const SAMPLE_SERVICE = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Balayage complet",
  priceCents: 20000,
  durationMinutes: 180,
  currency: "EUR",
};

const CHEAP_SERVICE = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "Épilation sourcils",
  priceCents: 1000,
  durationMinutes: 15,
  currency: "EUR",
};

describe("ClientPaymentsSettings", () => {
  it("calls POST /api/client-payments/connect and persists rule via client_payment_rule action", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          ready: false,
          url: "https://connect.stripe.com/setup/e/acct_123",
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);
    saveRuleMock.mockResolvedValue({
      ok: true,
      data: { mode: "deposit", label: "arrhes", unit: "percent", value: 30 },
    });

    render(
      <ClientPaymentsSettings
        services={[SAMPLE_SERVICE]}
        initialRule={{ mode: "none" }}
        loadRuleOnSelect={false}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Connecter mon compte Stripe/i }),
    );
    expect(
      await screen.findByRole("link", {
        name: /Ouvrir l’activation sécurisée Stripe/i,
      }),
    ).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Type de protection/i), {
      target: { value: "arrhes" },
    });
    expect(screen.getByText(/Arrhes de 60.*\(30 %\)/i)).toBeTruthy();
    expect(screen.queryByText(/Mention exacte/i)).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: /Enregistrer cette règle/i }),
    );
    expect(
      await screen.findByText(/Règle enregistrée pour « Balayage complet »/i),
    ).toBeTruthy();
    expect(saveRuleMock).toHaveBeenCalledWith({
      serviceId: SAMPLE_SERVICE.id,
      rule: { mode: "deposit", label: "arrhes", unit: "percent", value: 30 },
    });
  });

  it("shows active notice when Stripe Connect returns { ready: true } without onboarding url", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: { ready: true } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <ClientPaymentsSettings
        services={[SAMPLE_SERVICE]}
        initialRule={{ mode: "none" }}
        loadRuleOnSelect={false}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Connecter mon compte Stripe/i }),
    );
    expect(
      await screen.findByText(/Compte Stripe Connect actif/i),
    ).toBeTruthy();
  });

  it("blocks saving and shows an error when the existing rule cannot be read", async () => {
    getRuleMock.mockResolvedValueOnce({
      ok: false,
      error: { code: "internal", message: "unreadable" },
    });

    render(
      <ClientPaymentsSettings
        services={[SAMPLE_SERVICE, CHEAP_SERVICE]}
        initialRule={{ mode: "none" }}
      />,
    );

    // Switch service -> triggers getServicePaymentRuleAction which fails
    fireEvent.change(screen.getByLabelText(/^Prestation$/i), {
      target: { value: CHEAP_SERVICE.id },
    });

    expect(await screen.findByText(/Règle actuelle illisible/i)).toBeTruthy();
    const saveBtn = screen.getByRole("button", {
      name: /Enregistrer cette règle/i,
    }) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);
    expect(saveRuleMock).not.toHaveBeenCalled();
  });

  it("warns live and blocks save when a percentage yields less than 0,50 €", () => {
    render(
      <ClientPaymentsSettings
        services={[CHEAP_SERVICE]}
        initialRule={{
          mode: "deposit",
          label: "acompte",
          unit: "percent",
          value: 4,
        }}
        loadRuleOnSelect={false}
      />,
    );

    // 4% of 10 € = 0,40 € < 0,50 € Stripe minimum
    expect(
      screen.getByText(/Montant inférieur au minimum Stripe/i),
    ).toBeTruthy();
    const saveBtn = screen.getByRole("button", {
      name: /Enregistrer cette règle/i,
    }) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);
  });

  it("shows explicit error and blocks saving when services fail to load", () => {
    render(
      <ClientPaymentsSettings
        services={[]}
        servicesLoadError
        loadRuleOnSelect={false}
      />,
    );

    expect(screen.getByText(/Prestations indisponibles/i)).toBeTruthy();
    const saveBtn = screen.getByRole("button", {
      name: /Enregistrer cette règle/i,
    }) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);
  });
});
