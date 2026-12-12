// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { GiftCardDto } from "../schemas/growth";
import { GrowthStudio } from "./growth-studio";

const issueSpy = vi.fn().mockResolvedValue({
  ok: true,
  data: {
    id: "11111111-1111-4111-8111-111111111111",
    code: "HIG-ABCD-2345",
    initialAmountCents: 8000,
    remainingAmountCents: 8000,
    currency: "EUR",
    buyerName: "Claire",
    recipientName: "Julie",
    recipientEmail: null,
    personalMessage: null,
    status: "active",
    expiresAt: "2027-12-13T00:00:00.000Z",
    createdAt: "2026-12-13T00:00:00.000Z",
  } satisfies GiftCardDto,
});

const redeemSpy = vi.fn().mockResolvedValue({
  ok: true,
  data: {
    giftCardId: "11111111-1111-4111-8111-111111111111",
    remainingAmountCents: 2000,
    status: "active",
    replayed: false,
  },
});

const saveReviewsSpy = vi.fn().mockResolvedValue({
  ok: true,
  data: {
    enabled: true,
    googleReviewUrl: "https://g.page/r/maison-alma/review",
    delayHours: 24,
    customMessage: null,
  },
});

vi.mock("../actions/growth", () => ({
  issueGiftCardAction: (...args: unknown[]) => issueSpy(...args),
  redeemGiftCardAction: (...args: unknown[]) => redeemSpy(...args),
  voidGiftCardAction: vi.fn(),
  saveReviewSettingsAction: (...args: unknown[]) => saveReviewsSpy(...args),
}));

afterEach(() => {
  cleanup();
  issueSpy.mockClear();
  redeemSpy.mockClear();
  saveReviewsSpy.mockClear();
});

describe("GrowthStudio", () => {
  it("issues a gift card and redeems a partial amount cleanly", async () => {
    render(
      <GrowthStudio
        businessName="Maison Alma"
        initialCards={[]}
        initialReviewSettings={{
          enabled: false,
          googleReviewUrl: null,
          delayHours: 24,
          customMessage: null,
        }}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Montant \(€\)/i), {
      target: { value: "80" },
    });
    fireEvent.change(screen.getByLabelText(/Offert par/i), {
      target: { value: "Claire" },
    });
    fireEvent.change(screen.getByLabelText(/Pour \(bénéficiaire\)/i), {
      target: { value: "Julie" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Créer la carte cadeau/i }),
    );

    expect(await screen.findByText("HIG-ABCD-2345")).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Débiter \(€\)/i), {
      target: { value: "60" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Encaisser \/ débiter/i }),
    );

    expect(await screen.findByText(/Solde restant : 20/i)).toBeTruthy();
  });

  it("saves Google Review J+1 settings", async () => {
    render(
      <GrowthStudio
        businessName="Maison Alma"
        initialCards={[]}
        initialReviewSettings={{
          enabled: false,
          googleReviewUrl: null,
          delayHours: 24,
          customMessage: null,
        }}
      />,
    );

    fireEvent.click(screen.getByRole("tab", { name: /Avis Google J\+1/i }));
    fireEvent.click(
      screen.getByRole("switch", { name: /Activer la relance d’avis Google/i }),
    );
    fireEvent.change(screen.getByLabelText(/Lien direct d’avis Google/i), {
      target: { value: "https://g.page/r/maison-alma/review" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Enregistrer les réglages/i }),
    );

    expect(
      await screen.findByText(/Réglages d’avis Google enregistrés/i),
    ).toBeTruthy();
    expect(saveReviewsSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        enabled: true,
        googleReviewUrl: "https://g.page/r/maison-alma/review",
        delayHours: 24,
      }),
    );
  });
});
