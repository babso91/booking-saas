import { durationLabel } from "@/features/services/client/service-form";

import type { PaymentPolicy } from "./api";

// What her clients are asked before they book, in figures and in words. The
// server computes the same amount and refuses any other (quote_changed).

/** The amount in cents for this price; null when the rule cannot apply. */
export function amountOf(policy: PaymentPolicy, priceCents: number) {
  const cents =
    policy.unit === "cents"
      ? policy.value
      : Math.round((priceCents * policy.value) / 100);
  return cents >= 50 && cents <= priceCents ? cents : null;
}

/** « l’acompte », « les arrhes », with what agrees with it. */
export const depositWords = {
  acompte: { the: "l’acompte", of: "d’acompte", title: "Acompte" },
  arrhes: { the: "les arrhes", of: "d’arrhes", title: "Arrhes" },
  total: { the: "la prestation", of: "au total", title: "Prestation" },
} as const;

/** When cancelling is late: « moins de 48 h avant », « moins de 5 jours avant ». */
export const lateWords = (delayDays: number) =>
  delayDays <= 2
    ? `moins de ${delayDays * 24} h avant`
    : `moins de ${delayDays} jours avant`;

/** Without a delay of her own, the server takes this one. */
export const DEFAULT_CANCEL_LEAD = 1440;

/** « au moins 24 h avant », « au moins 3 jours avant ». */
export const inTimeWords = (minutes: number) =>
  minutes === 0
    ? "avant le début"
    : `au moins ${minutes > 2880 && minutes % 1440 === 0 ? `${minutes / 1440} jours` : durationLabel(minutes)} avant`;

/** Moving a visit herself wins no new delay: said before she pays or moves. */
export const MOVE_KEEPS_DELAY =
  "Si vous déplacez votre rendez-vous, le délai d’annulation reste compté sur la date d’origine, ou sur la nouvelle si elle est plus proche.";

/** What goes back if the customer cancels: rounded as the server does. */
export function goesBack(
  policy: Extract<PaymentPolicy, { mode: "deposit" }>,
  amountCents: number,
) {
  const without = (kept: number) =>
    amountCents - Math.round((amountCents * kept) / 100);
  return {
    inTime: without(policy.keepOnTime ?? (policy.label === "total" ? 0 : 100)),
    late: without(policy.keepLate ?? 100),
  };
}

/** Until when the slot is kept, in whole minutes, said without a false
    precision. A second is let go: her clock and the server's never agree to
    the millisecond, and ten minutes must not read « 11 min ». */
export const minutesLeft = (until: number, now: number) =>
  Math.max(1, Math.ceil((until - now - 1_000) / 60_000));
