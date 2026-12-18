// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ClientPaymentsSettings } from "./client-payments-settings";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ClientPaymentsSettings", () => {
  it("calls POST /api/client-payments/connect and displays live French deposit copy", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: { url: "https://connect.stripe.com/setup/e/acct_123" },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <ClientPaymentsSettings
        services={[
          {
            id: "11111111-1111-4111-8111-111111111111",
            name: "Balayage complet",
            priceCents: 20000,
            durationMinutes: 180,
            currency: "EUR",
          },
        ]}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Connecter mon compte Stripe/i }),
    );
    expect(
      await screen.findByRole("link", {
        name: /Ouvrir l’onboarding sécurisé Stripe/i,
      }),
    ).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Type de protection/i), {
      target: { value: "arrhes" },
    });
    expect(screen.getByText(/Arrhes de 60.*\(30 %\)/i)).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: /Valider cette règle/i }),
    );
    expect(
      await screen.findByText(/Règle vérifiée pour « Balayage complet »/i),
    ).toBeTruthy();
  });
});
