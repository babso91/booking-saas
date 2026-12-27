// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ClientTermProvider } from "@/features/experience/studio/wording";
import { CLIENTE } from "@/features/wording/model";

import type { CatalogServiceOption, GroupQuoteDto } from "../model";

const createMock = vi.fn();
const revokeMock = vi.fn();

vi.mock("../actions", () => ({
  createGroupQuoteAction: (input: unknown) => createMock(input),
  revokeGroupQuoteAction: (input: unknown) => revokeMock(input),
}));

import { GroupQuotesStudio } from "./group-quotes-studio";
import { PublicQuoteView } from "./public-quote-view";

const catalog: CatalogServiceOption[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Maquillage mariée",
    priceCents: 16000,
    durationMinutes: 90,
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    name: "Maquillage invitée",
    priceCents: 6500,
    durationMinutes: 45,
  },
];

const sampleQuote: GroupQuoteDto = {
  id: "33333333-3333-4333-8333-333333333333",
  businessName: "Atelier Yasmine",
  businessSlug: "atelier-yasmine",
  status: "sent",
  issuedAt: "2026-12-16T10:00:00Z",
  expiresAt: "2026-12-30T10:00:00Z",
  acceptedAt: null,
  revokedAt: null,
  draft: {
    title: "Devis — Maquillage mariée",
    clientName: "Camille",
    eventDate: "2027-06-12",
    locationNote: "En studio",
    lines: [
      {
        id: "svc-1-11111111",
        serviceId: catalog[0]!.id,
        label: "Maquillage mariée",
        quantity: 1,
        unitPriceCents: 16000,
        unitDurationMinutes: 90,
      },
    ],
    discountPercent: 0,
    depositMode: "deposit",
    depositPercent: 30,
    validDays: 14,
    currency: "EUR",
    notes: "",
  },
  totals: {
    subtotalCents: 16000,
    discountCents: 0,
    totalCents: 16000,
    depositCents: 4800,
    remainingCents: 11200,
    totalDurationMinutes: 90,
  },
};

describe("GroupQuotesStudio & PublicQuoteView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createMock.mockResolvedValue({
      ok: true,
      data: {
        quote: sampleQuote,
        token: "a".repeat(64),
        path: `/devis/${"a".repeat(64)}`,
      },
    });
    revokeMock.mockResolvedValue({
      ok: true,
      data: {
        ...sampleQuote,
        status: "revoked",
        revokedAt: "2026-12-16T11:00:00Z",
      },
    });
  });

  it("loads lines from real catalog, uses client wording, persists and revokes quotes", async () => {
    render(
      <ClientTermProvider term={CLIENTE}>
        <GroupQuotesStudio
          businessName="Atelier Yasmine"
          businessSlug="atelier-yasmine"
          catalogServices={catalog}
        />
      </ClientTermProvider>,
    );

    expect(screen.getByText(/Prénom \/ nom de la cliente/)).toBeTruthy();
    expect(screen.getByDisplayValue("Maquillage mariée")).toBeTruthy();

    // Add second service from real catalog
    fireEvent.change(screen.getByLabelText(/Ajouter depuis ton catalogue/), {
      target: { value: catalog[1]!.id },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /\+ Ajouter au devis/ }),
    );
    expect(screen.getByDisplayValue("Maquillage invitée")).toBeTruthy();

    // Persist server-side quote
    fireEvent.click(
      screen.getByRole("button", {
        name: /Enregistrer et créer le lien privé/,
      }),
    );
    expect(
      await screen.findByText(/Lien privé prêt pour ta cliente/),
    ).toBeTruthy();
    expect(createMock).toHaveBeenCalledTimes(1);
    const callArg = createMock.mock.calls[0]![0] as {
      requestId: string;
      draft: { lines: Array<{ serviceId?: string }> };
    };
    expect(callArg.draft.lines[0]?.serviceId).toBe(catalog[0]!.id);
    expect(callArg.draft.lines[1]?.serviceId).toBe(catalog[1]!.id);

    // Revoke saved quote from history
    fireEvent.click(screen.getByRole("button", { name: /^Retirer$/ }));
    expect(
      await screen.findByText(
        /Devis retiré : le lien ne peut plus être accepté/,
      ),
    ).toBeTruthy();
    expect(revokeMock).toHaveBeenCalledWith({ quoteId: sampleQuote.id });
  });

  it("hides raw server errors and reuses the same requestId on retry", async () => {
    createMock.mockResolvedValueOnce({
      ok: false,
      error: {
        code: "quota_exceeded",
        message: "RAW_PG_SECRET_DETAIL",
      },
    });

    render(
      <GroupQuotesStudio
        businessName="Atelier Yasmine"
        businessSlug="atelier-yasmine"
        catalogServices={catalog}
      />,
    );

    const submit = screen.getByRole("button", {
      name: /Enregistrer et créer le lien privé/,
    });
    fireEvent.click(submit);

    expect(
      await screen.findByText(/atteint la limite de devis enregistrés/),
    ).toBeTruthy();
    expect(screen.queryByText(/RAW_PG_SECRET_DETAIL/)).toBeNull();

    // Retry without changing draft -> exact same requestId
    fireEvent.click(submit);
    expect(await screen.findByText(/Lien privé prêt/)).toBeTruthy();
    expect(createMock).toHaveBeenCalledTimes(2);
    const first = (createMock.mock.calls[0]![0] as { requestId: string })
      .requestId;
    const second = (createMock.mock.calls[1]![0] as { requestId: string })
      .requestId;
    expect(first).toBe(second);
  });

  it("performs real server acceptance on PublicQuoteView before showing booking link", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            ...sampleQuote,
            status: "accepted",
            acceptedAt: "2026-12-16T12:00:00Z",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(
      <PublicQuoteView initialQuote={sampleQuote} token={"a".repeat(64)} />,
    );

    // Before acceptance: real accept button is present, no false "Accepter et réserver" link
    expect(screen.queryByText(/Accepter et réserver/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Accepter ce devis/ }));

    expect(await screen.findByText(/Devis accepté/)).toBeTruthy();
    expect(
      screen.getByRole("link", {
        name: /Voir les créneaux sur Atelier Yasmine/,
      }),
    ).toBeTruthy();
    expect(fetchSpy).toHaveBeenCalledWith(
      `/api/public/quotes/${"a".repeat(64)}/accept`,
      expect.objectContaining({ method: "POST" }),
    );
    fetchSpy.mockRestore();
  });

  it("surfaces backend load failures explicitly instead of showing an empty list or empty catalog", () => {
    render(
      <ClientTermProvider term={CLIENTE}>
        <GroupQuotesStudio
          businessName="Atelier Yasmine"
          businessSlug="atelier-yasmine"
          catalogServices={[]}
          initialQuotes={[]}
          catalogLoadError
          quotesLoadError
        />
      </ClientTermProvider>,
    );

    expect(screen.getByText(/Liste indisponible/)).toBeTruthy();
    expect(screen.getByText(/Catalogue indisponible/)).toBeTruthy();
    expect(screen.queryByText(/Aucun devis enregistré/)).toBeNull();
    expect(screen.queryByText(/Ton catalogue est encore vide/)).toBeNull();
  });

  it("resets depositPercent to 0 when switching to none and restores >= 5 when switching back", () => {
    render(
      <ClientTermProvider term={CLIENTE}>
        <GroupQuotesStudio
          businessName="Atelier Yasmine"
          businessSlug="atelier-yasmine"
          catalogServices={catalog}
        />
      </ClientTermProvider>,
    );

    const depositSelect = screen.getByLabelText(/Type de versement/);
    const percentInput = screen.getByLabelText(
      /Pourcentage/,
    ) as HTMLInputElement;

    expect(percentInput.value).toBe("30");
    fireEvent.change(depositSelect, { target: { value: "none" } });
    expect(percentInput.value).toBe("0");
    expect(percentInput.disabled).toBe(true);

    fireEvent.change(depositSelect, { target: { value: "arrhes" } });
    expect(percentInput.value).toBe("30");
    expect(percentInput.disabled).toBe(false);
  });
});
