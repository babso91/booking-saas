import type { OffersActions } from "@/features/money/offers-actions";
import type { OfferDto, OffersBook } from "@/features/offers-server/data";
import type { OfferInput } from "@/features/offers-server/schemas";

import { SAMPLE_TODAY } from "./sample-week";

const id = (index: number) =>
  `00000000-0000-4000-9000-${String(index).padStart(12, "0")}`;
const offer = (index: number, change: Partial<OfferDto>): OfferDto => ({
  id: id(index),
  kind: "offer",
  code: null,
  label: "Offre",
  percentOff: null,
  amountOffCents: null,
  serviceIds: null,
  validUntil: null,
  lastDay: null,
  weekdays: null,
  localStartMinute: null,
  localEndMinute: null,
  quotaLimit: null,
  quotaUsed: 0,
  state: "active",
  version: 1,
  ...change,
});

/** Invented offers kept in memory: created, stopped and resumed for real. */
export function sampleOffers(some: boolean) {
  let offers = some
    ? [
        offer(1, {
          label: "Heures creuses",
          percentOff: 20,
          weekdays: [2, 4],
          localStartMinute: 540,
          localEndMinute: 720,
          quotaUsed: 12,
        }),
        offer(2, {
          kind: "code",
          code: "BIENVENUE",
          label: "Première visite",
          amountOffCents: 1000,
          quotaLimit: 50,
          quotaUsed: 18,
        }),
        offer(3, {
          label: "Fête des voisins",
          percentOff: 15,
          serviceIds: [id(101), id(102)],
          state: "paused",
          quotaUsed: 4,
        }),
        offer(4, {
          kind: "code",
          code: "RENTREE",
          label: "Rentrée",
          percentOff: 10,
          lastDay: "2026-09-30",
          quotaUsed: 31,
        }),
      ]
    : [];
  const book = (): OffersBook => ({
    today: SAMPLE_TODAY,
    currency: "EUR",
    services: (
      [
        ["Pose volume russe", 9500],
        ["Rehaussement & teinture", 6500],
        ["Remplissage", 5000],
        ["Pose cil à cil", 8000],
        ["Dépose", 2500],
      ] as const
    ).map(([name, priceCents], index) => ({
      id: id(101 + index),
      name,
      priceCents,
      active: true,
    })),
    offers,
  });
  const wait = <T>(data: T) =>
    new Promise<{ ok: true; data: T }>((done) =>
      setTimeout(() => done({ ok: true, data }), 600),
    );
  const actions: OffersActions = {
    getOffersAction: () => wait(book()),
    createOfferAction: (input) => {
      const { lastDay, ...rule } = input as OfferInput;
      const created = offer(offers.length + 1, {
        ...(rule as Partial<OfferDto>),
        lastDay: lastDay ?? null,
      });
      offers = [created, ...offers];
      return wait(created);
    },
    setPromotionStateAction: (input) => {
      const { promotionId, state } = input as {
        promotionId: string;
        state: OfferDto["state"];
      };
      const found = offers.find((item) => item.id === promotionId)!;
      const next = { ...found, state, version: found.version + 1 };
      offers = offers.map((item) => (item === found ? next : item));
      return wait(next);
    },
  };
  return { book, actions };
}
