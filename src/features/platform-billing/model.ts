import { formatPrice } from "@/features/agenda/client/money";

// What her plan screen reads from the billing actions
// (docs/PLATFORM_BILLING_CONTRACT.md), typed once here.

export type PlanCode = "core" | "signature";
export type Cadence = "monthly" | "yearly";

export type Offer = {
  planCode: PlanCode;
  priceVersionId: string;
  cadence: "month" | "year";
  amountMinor: number;
  currency: string;
  displayTaxMode: "ttc" | "ht";
  provisional: boolean;
};

export type Pending = {
  commandId: string;
  status: "requested" | "requires_action" | "scheduled";
  target: { plan: PlanCode; cadence: Cadence };
  effectiveAt: string | null;
};

export type Summary = {
  plan: PlanCode;
  cadence: Cadence;
  state: "trialing" | "active" | "past_due" | "ended";
  revision: number;
  /** null once it stops, or while a payment is late. */
  renewsAt: string | null;
  graceUntil: string | null;
  cancellation: { effectiveAt: string; requestedAt: string } | null;
  upcomingAppointments: number;
  /** When the page stops taking bookings, or stopped; null: not planned. */
  bookingStopsAt?: string | null;
  /** The free trial (docs/FREE_TRIAL_CONTRACT.md); null once it is over for good. */
  trial?: {
    state: "not_started" | "running" | "secured" | "ended";
    endsAt: string | null;
    chargesImmediately: boolean;
  } | null;
  pending: Pending | null;
};

export type Quote = {
  quoteId: string;
  currency: string;
  target: { plan: PlanCode; cadence: Cadence };
  dueNowMinor: number;
  nextCharge: { at: string | null; amountMinor: number };
  effective:
    { mode: "after_verified_payment" } | { mode: "end_of_period"; at: string };
  revision: number;
};

export type Command = { commandId: string; status: Pending["status"] };

const offerCadence = { monthly: "month", yearly: "year" } as const;

export function offerFor(offers: Offer[], plan: PlanCode, cadence: Cadence) {
  return offers.find(
    (offer) =>
      offer.planCode === plan && offer.cadence === offerCadence[cadence],
  );
}

/** Months offered by paying yearly (« 2 mois offerts »), 0 if none. */
export function monthsOffered(offers: Offer[], plan: PlanCode) {
  const month = offerFor(offers, plan, "monthly");
  const year = offerFor(offers, plan, "yearly");
  if (!month || !year || month.amountMinor <= 0) return 0;
  return Math.max(
    0,
    Math.round((month.amountMinor * 12 - year.amountMinor) / month.amountMinor),
  );
}

/** A price as she reads it: « 29 € », « 9,50 € » (no « ,00 »). */
export function euros(minor: number, currency: string) {
  const text = formatPrice(minor, currency);
  return minor % 100 === 0 ? text.replace(/[,.]00(?=\D*$)/, "") : text;
}

export const cadenceWord = { monthly: "mois", yearly: "an" } as const;

export function longDate(iso: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(iso));
}

/**
 * What she is paying for, kept across the Stripe round trip so the return
 * can tell her payment went through (her plan became it) from a failure.
 */
export type Intent = {
  commandId: string;
  plan: PlanCode;
  cadence: Cadence;
  amountMinor: number;
  currency: string;
};

const INTENT_KEY = "higani:billing-intent";

export function keepIntent(intent: Intent) {
  try {
    sessionStorage.setItem(INTENT_KEY, JSON.stringify(intent));
  } catch {
    // Private mode: the return falls back on her pending change.
  }
}

/** Her kept intent, raw (a stable snapshot for useSyncExternalStore). */
export function intentSnapshot(): string | null {
  try {
    return sessionStorage.getItem(INTENT_KEY);
  } catch {
    return null;
  }
}

export function parseIntent(raw: string | null): Intent | null {
  try {
    return raw ? (JSON.parse(raw) as Intent) : null;
  } catch {
    return null;
  }
}

export function dropIntent() {
  try {
    sessionStorage.removeItem(INTENT_KEY);
  } catch {}
}

/** Where her payment stands, read from her summary after the return. */
export function paymentOutcome(
  summary: Summary,
  target: { plan: PlanCode; cadence: Cadence } | null,
): "waiting" | "paid" | "failed" {
  if (summary.pending && summary.pending.status !== "scheduled")
    return "waiting";
  if (!target) return "paid";
  return summary.plan === target.plan && summary.cadence === target.cadence
    ? "paid"
    : "failed";
}

/** A barcode for her receipt: bar widths drawn from the command id. */
export function barcode(seed: string, bars = 34) {
  let hash = 2166136261;
  const widths: number[] = [];
  for (let i = 0; i < bars; i += 1) {
    hash ^= seed.charCodeAt(i % Math.max(1, seed.length)) + i;
    hash = Math.imul(hash, 16777619) >>> 0;
    widths.push(1 + (hash % 3));
  }
  return widths;
}
