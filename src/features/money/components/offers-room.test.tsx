// @vitest-environment jsdom
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { OfferDto, OffersBook } from "@/features/offers-server/data";
import { offerInputSchema } from "@/features/offers-server/schemas";

import { conditions, offerStatus, reducedPrice } from "../offers";
import { OffersActionsContext, type OffersActions } from "../offers-actions";
import { OffersRoom } from "./offers-room";

const A = "00000000-0000-4000-9000-000000000001";
const B = "00000000-0000-4000-9000-000000000002";
const offer: OfferDto = {
  id: A,
  kind: "offer",
  code: null,
  label: "Heures creuses",
  percentOff: 20,
  amountOffCents: null,
  serviceIds: null,
  validUntil: null,
  lastDay: null,
  weekdays: [2, 4],
  localStartMinute: 540,
  localEndMinute: 720,
  quotaLimit: null,
  quotaUsed: 3,
  state: "active",
  version: 4,
};
const book: OffersBook = {
  today: "2026-10-12",
  currency: "EUR",
  services: [
    { id: A, name: "Taille", priceCents: 6500, active: true },
    { id: B, name: "Conseil", priceCents: 999, active: true },
    { id: "gone", name: "Ancienne", priceCents: 100, active: false },
  ],
  offers: [offer],
};

function room(initial: OffersBook, answers: Partial<OffersActions> = {}) {
  const create = vi.fn(async (input: unknown) => ({
    ok: true as const,
    data: { ...offer, ...(input as Partial<OfferDto>), id: B, version: 1 },
  }));
  const actions = {
    createOfferAction: create,
    getOffersAction: vi.fn(async () => ({ ok: true as const, data: initial })),
    setPromotionStateAction: vi.fn(async (input: unknown) => ({
      ok: true as const,
      data: {
        ...offer,
        state: (input as { state: "paused" }).state,
        version: 5,
      },
    })),
    ...answers,
  } as unknown as OffersActions;
  render(
    <OffersActionsContext value={actions}>
      <OffersRoom initial={initial} slug="atelier" />
    </OffersActionsContext>,
  );
  return { actions, create };
}

describe("what an offer says", () => {
  it("cuts a price like the server: rounded in her favour, never below zero", () => {
    const percent = { percentOff: 15, amountOffCents: null };
    expect(reducedPrice(percent, 999)).toBe(850); // 149.85 taken off as 149
    expect(reducedPrice({ percentOff: null, amountOffCents: 1000 }, 999)).toBe(
      0,
    );
  });

  it("is over after its last day, used up at its limit", () => {
    const day = "2026-10-12";
    expect(offerStatus({ ...offer, lastDay: day }, day)).toBe("active");
    expect(offerStatus({ ...offer, lastDay: "2026-10-11" }, day)).toBe("over");
    expect(offerStatus({ ...offer, quotaLimit: 3 }, day)).toBe("used");
  });

  it("names its days, its hours and its last day", () => {
    expect(
      conditions(
        { ...offer, lastDay: "2026-10-31" },
        book.services,
        "2026-10-12",
      ),
    ).toEqual([
      "Toutes tes prestations",
      "Pour un rendez-vous le mardi ou le jeudi, de 09:00 à 12:00",
      "À réserver jusqu’au samedi 31 octobre",
    ]);
  });
});

describe("her room of offers", () => {
  it("stops the offer shown, with the version she saw", async () => {
    const { actions } = room(book);
    fireEvent.click(screen.getByRole("button", { name: "Mettre en pause" }));
    await screen.findByText(/les prix sont revenus à la normale/);
    expect(actions.setPromotionStateAction).toHaveBeenCalledWith({
      promotionId: A,
      state: "paused",
      expectedVersion: 4,
    });
    expect(screen.getByRole("button", { name: "Relancer" })).toBeTruthy();
  });

  it("reads again what another device changed", async () => {
    const { actions } = room(book, {
      setPromotionStateAction: vi.fn(async () => ({
        ok: false as const,
        error: { code: "version_conflict" as const, message: "" },
      })) as unknown as OffersActions["setPromotionStateAction"],
      getOffersAction: vi.fn(async () => ({
        ok: true as const,
        data: { ...book, offers: [{ ...offer, state: "paused" as const }] },
      })),
    });
    fireEvent.click(screen.getByRole("button", { name: "Mettre en pause" }));
    expect(
      await screen.findByRole("button", { name: "Relancer" }),
    ).toBeTruthy();
    expect(actions.getOffersAction).toHaveBeenCalledOnce();
  });

  it("creates a code from a start, and gives its link", async () => {
    const { create } = room({ ...book, offers: [] });
    fireEvent.click(screen.getByRole("button", { name: /^Bienvenue/ }));
    const sheet = within(screen.getByRole("dialog"));
    fireEvent.change(sheet.getByRole("textbox", { name: "Le code" }), {
      target: { value: "bien venue" },
    });
    // The least dear service costs less than 10 €: free, never negative.
    expect(sheet.getByText("0 €")).toBeTruthy();
    fireEvent.click(sheet.getByRole("button", { name: "Activer ce code" }));
    await waitFor(() => expect(create).toHaveBeenCalledOnce());
    const sent = create.mock.calls[0]![0];
    expect(sent).toEqual({
      kind: "code",
      code: "BIENVENUE",
      label: "Bienvenue",
      amountOffCents: 1000,
      serviceIds: null,
      weekdays: null,
      localStartMinute: null,
      localEndMinute: null,
      quotaLimit: null,
    });
    expect(offerInputSchema.safeParse(sent).success).toBe(true);
    const link = await screen.findByRole("link", { name: /atelier/ });
    expect(link.getAttribute("href")).toContain("/b/atelier?code=BIENVENUE");
  });

  it("sends nothing while something is missing", async () => {
    const { create } = room(book);
    fireEvent.click(screen.getByRole("button", { name: "Nouvelle offre" }));
    const sheet = within(screen.getByRole("dialog"));
    fireEvent.click(sheet.getByRole("radio", { name: "Certaines" }));
    fireEvent.click(sheet.getByRole("button", { name: "Lancer l’offre" }));
    expect(await sheet.findByText(/Donne-lui un nom/)).toBeTruthy();
    expect(sheet.getByText("Choisis au moins une prestation.")).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
  });
});
