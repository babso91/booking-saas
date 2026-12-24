import { timeFromMinutes } from "@/features/agenda/client/dates";
import type { OfferDto, OffersBook } from "@/features/offers-server/data";
import { dayLabel } from "@/features/public-booking/client/business-time";

import { euros } from "./model";

type Service = OffersBook["services"][number];
type Reduction = Pick<OfferDto, "percentOff" | "amountOffCents">;

/** Where an offer stands: only « active » lowers a price. */
export function offerStatus(offer: OfferDto, today: string) {
  if (offer.lastDay && offer.lastDay < today) return "over";
  if (offer.quotaLimit && offer.quotaUsed >= offer.quotaLimit) return "used";
  return offer.state;
}
export const statusWords = {
  active: "En ce moment",
  paused: "En pause",
  over: "Terminée",
  used: "Épuisée",
};

/** « −20 % », « −10 € ». */
export const gives = (
  { percentOff, amountOffCents }: Reduction,
  currency: string,
) =>
  `−${percentOff === null ? euros(amountOffCents ?? 0, currency) : `${percentOff}\u00a0%`}`;

/** The price left to pay, cut like the server does. Only shown, never sent. */
export function reducedPrice(
  { percentOff, amountOffCents }: Reduction,
  cents: number,
) {
  const off = amountOffCents ?? Math.floor((cents * (percentOff ?? 0)) / 100);
  return cents - Math.min(cents, off);
}

export const weekdays = [
  "lundi",
  "mardi",
  "mercredi",
  "jeudi",
  "vendredi",
  "samedi",
  "dimanche",
];
const list = (items: string[], last = "et") =>
  items.join(", ").replace(/, ([^,]*)$/, ` ${last} $1`);

export const servicesOf = (
  offer: Pick<OfferDto, "serviceIds">,
  all: Service[],
) =>
  all.filter(
    ({ id, active }) =>
      active && (!offer.serviceIds || offer.serviceIds.includes(id)),
  );

/** What it asks, in the order she would say it. */
export function conditions(offer: OfferDto, all: Service[], today: string) {
  const { weekdays: days, localStartMinute: from, localEndMinute: to } = offer;
  const on = servicesOf(offer, all).map(({ name }) => name);
  const hours =
    from !== null && to !== null
      ? `de ${timeFromMinutes(from)} à ${timeFromMinutes(to)}`
      : from !== null
        ? `à partir de ${timeFromMinutes(from)}`
        : to !== null
          ? `avant ${timeFromMinutes(to)}`
          : null;
  const when = [
    days
      ? list(
          days.map((day) => `le ${weekdays[day - 1]}`),
          "ou",
        )
      : null,
    hours,
  ].filter(Boolean);
  return [
    !offer.serviceIds
      ? "Toutes tes prestations"
      : !on.length
        ? "Aucune prestation en ligne"
        : on.length > 2
          ? `${on.length} prestations`
          : list(on),
    when.length ? `Pour un rendez-vous ${when.join(", ")}` : null,
    offer.lastDay
      ? `À réserver jusqu’au ${dayLabel(offer.lastDay, offer.lastDay.slice(0, 4) !== today.slice(0, 4))}`
      : null,
  ].filter((line) => line !== null);
}

/** « Utilisée 12 fois sur 50 ». */
export function uses({ quotaUsed, quotaLimit }: OfferDto) {
  if (!quotaLimit)
    return quotaUsed ? `Utilisée ${quotaUsed} fois` : "Pas encore utilisée";
  return `Utilisée ${quotaUsed} fois sur ${quotaLimit}`;
}
