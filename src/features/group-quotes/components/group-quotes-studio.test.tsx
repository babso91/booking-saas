// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../actions", () => ({
  createSignedQuoteLinkAction: vi.fn().mockResolvedValue({
    ok: true,
    data: {
      token: "signed.token",
      path: "/devis/signed.token",
      expiresAt: "2026-12-29T12:00:00Z",
    },
  }),
}));

import { GroupQuotesStudio } from "./group-quotes-studio";
import { PublicQuoteView } from "./public-quote-view";
import { CRAFT_QUOTE_PRESETS } from "../model";

describe("GroupQuotesStudio & PublicQuoteView", () => {
  it("switches craft presets, adds lines and generates a signed link", async () => {
    render(
      <GroupQuotesStudio
        businessName="Studio Yasmine"
        businessSlug="studio-yasmine"
      />,
    );

    expect(
      screen.getByText(/Composer un devis multi-personnes ou sur-mesure/),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: /Foyer · 2 chiens même passage/i }),
    );
    expect(screen.getByText(/Remise \(10 %\)/)).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: /\+ Ajouter une ligne/ }),
    );
    expect(screen.getByLabelText("Prestation ligne 3")).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: /Générer le lien devis client/ }),
    );
    expect(await screen.findByText(/Devis signé prêt à partager/)).toBeTruthy();
  });

  it("renders PublicQuoteView with lines, L214-1 notice and booking link", () => {
    const preset = CRAFT_QUOTE_PRESETS[0]!;
    render(
      <PublicQuoteView
        expired={false}
        payload={{
          v: 1,
          businessName: "Studio Yasmine",
          businessSlug: "studio-yasmine",
          issuedAt: "2026-12-15T12:00:00Z",
          expiresAt: "2026-12-29T12:00:00Z",
          draft: {
            ...preset.draft,
            clientName: "Clara",
            eventDate: "2027-06-20",
          },
        }}
      />,
    );

    expect(screen.getByText(/Forfait Mariage/)).toBeTruthy();
    expect(screen.getByText(/L214-1/)).toBeTruthy();
    const link = screen.getByRole("link", {
      name: /Accepter et réserver sur Studio Yasmine/,
    });
    expect(link.getAttribute("href")).toBe("/b/studio-yasmine");
  });
});
