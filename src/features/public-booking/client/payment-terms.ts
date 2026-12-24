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

/** Until when the slot is kept, in whole minutes, said without a false precision. */
export const minutesLeft = (until: number, now: number) =>
  Math.max(1, Math.ceil((until - now) / 60_000));
