import type { RequestKey } from "@/features/agenda/client/request-id";

import type { BookingCommand, PaymentPolicy, Quote } from "./api";

// Her payment under way, for one business page and this browser tab (session
// storage): a phone that reloads the tab, a sheet closed by mistake or her
// bank's page never lose it, and never make her pay twice. Never the card,
// nor the secret that opens its fields: that one is asked again.

export type HeldPayment = {
  command: BookingCommand;
  key: RequestKey;
  localStartsAt: string;
  quote: Quote;
  policy: PaymentPolicy;
  amountCents: number;
  checkoutId: string;
  /** Until when the slot is kept, on this device's clock. */
  until: number;
  /**
   * Whether her card was sent: `maybe` from the moment she pays until the
   * answer is read, `yes` once her bank accepted it.
   */
  sent: "no" | "maybe" | "yes";
};

const keyFor = (slug: string) => `public-booking-payment:${slug}`;

/** Fallback when session storage is unavailable: this page load only. */
const memory = new Map<string, string>();

export function readHeldPayment(slug: string): HeldPayment | null {
  const key = keyFor(slug);
  try {
    const raw = memory.get(key) ?? window.sessionStorage.getItem(key);
    const value = raw ? (JSON.parse(raw) as Partial<HeldPayment>) : null;
    // Never taken up under another business page.
    return value?.command?.slug === slug &&
      typeof value.key?.id === "string" &&
      typeof value.checkoutId === "string" &&
      typeof value.localStartsAt === "string" &&
      typeof value.until === "number" &&
      typeof value.amountCents === "number" &&
      typeof value.quote?.priceCents === "number" &&
      typeof value.policy?.mode === "string" &&
      (value.sent === "no" || value.sent === "maybe" || value.sent === "yes")
      ? (value as HeldPayment)
      : null;
  } catch {
    return null;
  }
}

export function writeHeldPayment(slug: string, value: HeldPayment | null) {
  const key = keyFor(slug);
  memory.delete(key);
  try {
    if (value) window.sessionStorage.setItem(key, JSON.stringify(value));
    else window.sessionStorage.removeItem(key);
  } catch {
    if (value) memory.set(key, JSON.stringify(value));
  }
}
