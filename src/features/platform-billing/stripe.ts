import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import type { z } from "zod";

import type { billingEventSchema } from "@/features/platform-billing/schemas";
import type { StripeEnv } from "@/lib/env/server";

// Stripe, the payment rail of her plan (docs/PLATFORM_BILLING_CONTRACT.md,
// "Stripe"). The billing engine quotes and applies; Stripe takes the money
// and its signed events become the engine's own (platform_ingest_event).
// Plain HTTPS calls: no SDK for a handful of requests.

type Params = Record<string, string | number | undefined>;
type StripeObject = Record<string, unknown> & {
  id: string;
  metadata?: Record<string, string>;
};
type BillingEvent = z.input<typeof billingEventSchema>;

const API_VERSION = "2024-06-20";

/** A refusal from Stripe, with its HTTP status (402: a declined card). */
export class StripeError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "StripeError";
  }
}

/**
 * Stripe refused for good (a deleted customer, a bad request): no event
 * will come and a retry cannot succeed. Network errors, 429 and 5xx are not.
 */
export const isDefinitiveRefusal = (error: unknown) =>
  error instanceof StripeError &&
  error.status >= 400 &&
  error.status < 500 &&
  error.status !== 402 &&
  error.status !== 429;

/** One Stripe API call. Throws on a refusal, without the key or the body. */
export async function stripe<T = StripeObject>(
  env: StripeEnv,
  method: "GET" | "POST",
  path: string,
  params: Params = {},
  idempotencyKey?: string,
): Promise<T> {
  const form = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) form.append(key, String(value));
  }
  const query = method === "GET" && form.size ? `?${form}` : "";
  const response = await fetch(`https://api.stripe.com/v1/${path}${query}`, {
    method,
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      "Stripe-Version": API_VERSION,
      ...(method === "POST"
        ? { "Content-Type": "application/x-www-form-urlencoded" }
        : {}),
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: method === "POST" ? form : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await response.json()) as T & {
    error?: { type?: string; code?: string };
  };
  if (!response.ok) {
    throw new StripeError(
      response.status,
      `Stripe ${response.status} ${body.error?.code ?? body.error?.type ?? ""}`.trim(),
    );
  }
  return body;
}

/**
 * Stripe's webhook signature: `Stripe-Signature: t=<seconds>,v1=<hex>`, an
 * HMAC-SHA256 of `<t>.<raw body>` with the endpoint secret, within five
 * minutes (a replayed old event is refused).
 */
export function verifyStripeSignature(
  raw: string,
  header: string | null,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
) {
  if (!header) return false;
  const parts = header.split(",").map((part) => part.split("="));
  const timestamp = Number(parts.find(([key]) => key === "t")?.[1]);
  if (!Number.isInteger(timestamp) || Math.abs(nowSeconds - timestamp) > 300) {
    return false;
  }
  const expected = Buffer.from(
    createHmac("sha256", secret)
      .update(`${timestamp}.${raw}`, "utf8")
      .digest("hex"),
  );
  return parts.some(([key, value]) => {
    if (key !== "v1" || !value) return false;
    const received = Buffer.from(value);
    return (
      received.length === expected.length && timingSafeEqual(received, expected)
    );
  });
}

export type StripeEvent = {
  id: string;
  type: string;
  created: number;
  data: { object: StripeObject };
};

/**
 * A Stripe event as the engine's billing event, or null when it is not one
 * of ours. A renewal names the period it pays (renewalOf). `sourceVersion` is the event's time: a later event of the same
 * object wins (shortcut: seconds fit the integer column until 2038, move to
 * bigint before).
 */
export function toBillingEvent(event: StripeEvent): BillingEvent | null {
  const object = event.data?.object ?? ({} as StripeObject);
  const metadata = object.metadata ?? {};
  // One billing event per Stripe object and type: two Stripe events for the
  // same payment are one payment.
  const base = {
    eventId: `${event.type}:${object.id}`,
    sourceVersion: event.created,
  };
  const currency =
    typeof object.currency === "string"
      ? object.currency.toUpperCase()
      : undefined;
  switch (event.type) {
    case "checkout.session.completed":
      if (!metadata.commandId || object.payment_status !== "paid") return null;
      return {
        ...base,
        kind: "payment_succeeded",
        commandId: metadata.commandId,
        amountMinor: object.amount_total as number,
        currency,
      };
    case "checkout.session.expired":
      return metadata.commandId
        ? { ...base, kind: "payment_failed", commandId: metadata.commandId }
        : null;
    case "payment_intent.succeeded":
      return metadata.renewalOf
        ? {
            ...base,
            kind: "renewal_succeeded",
            businessId: metadata.businessId,
            renewalOf: metadata.renewalOf,
            amountMinor: object.amount_received as number,
            currency,
          }
        : null;
    case "payment_intent.payment_failed":
      return metadata.renewalOf
        ? {
            ...base,
            kind: "renewal_failed",
            businessId: metadata.businessId,
            renewalOf: metadata.renewalOf,
            graceDays: 7,
          }
        : null;
    default:
      return null;
  }
}

const PLAN_NAMES: Record<string, string> = {
  core: "Core",
  signature: "Signature",
};
const CADENCE_NAMES: Record<string, string> = {
  monthly: "mensuel",
  yearly: "annuel",
};

export type CheckoutTarget = {
  commandId: string;
  plan: string;
  cadence: string;
  amountMinor: number;
  currency: string;
  expiresAt: string;
  customerId: string | null;
};

/**
 * Her payment page for a change waiting for its payment. Her card is saved
 * for the renewals. The page closes a minute before the change lapses, so
 * money never arrives for a lapsed change. A second click opens the same
 * page (idempotent per change).
 */
export async function createCheckout(
  env: StripeEnv,
  businessId: string,
  target: CheckoutTarget,
  customerId: string,
  appUrl: string,
) {
  const metadata = { commandId: target.commandId, businessId };
  const session = await stripe<StripeObject & { url: string }>(
    env,
    "POST",
    "checkout/sessions",
    {
      mode: "payment",
      locale: "fr",
      customer: customerId,
      client_reference_id: target.commandId,
      "payment_method_types[0]": "card",
      "line_items[0][quantity]": 1,
      "line_items[0][price_data][currency]": target.currency.toLowerCase(),
      "line_items[0][price_data][unit_amount]": target.amountMinor,
      "line_items[0][price_data][product_data][name]":
        `Higani ${PLAN_NAMES[target.plan] ?? target.plan} ${CADENCE_NAMES[target.cadence] ?? ""}`.trim(),
      "payment_intent_data[setup_future_usage]": "off_session",
      "payment_intent_data[metadata][commandId]": metadata.commandId,
      "payment_intent_data[metadata][businessId]": metadata.businessId,
      "metadata[commandId]": metadata.commandId,
      "metadata[businessId]": metadata.businessId,
      expires_at: Math.floor(new Date(target.expiresAt).getTime() / 1000) - 60,
      success_url: `${appUrl}/app/abonnement?paiement=ok`,
      cancel_url: `${appUrl}/app/abonnement?paiement=annule`,
    },
    `checkout:${target.commandId}`,
  );
  return session.url;
}

export type DueRenewal = {
  businessId: string;
  customerId: string;
  periodEnd: string;
  amountMinor: number;
};

/**
 * Charges one renewal with her saved card: never again once a charge for
 * this period succeeded or is in flight (its event may still be on its
 * way), and only under the attempt `reserve` gets (at most one per period
 * every 20 hours, even across overlapping runs; its amount is kept). Answers what happened; a declined card
 * comes back as Stripe's payment_failed event (renewal_failed); any other
 * refusal throws.
 */
export async function chargeRenewal(
  env: StripeEnv,
  renewal: DueRenewal,
  reserve: () => Promise<string | null>,
) {
  const customer = await stripe<
    StripeObject & {
      invoice_settings?: { default_payment_method?: string | null };
    }
  >(env, "GET", `customers/${renewal.customerId}`);
  const card = customer.invoice_settings?.default_payment_method;
  if (!card) return "no_card" as const;

  const { data: attempts } = await stripe<{
    data: (StripeObject & { status: string; created: number })[];
  }>(env, "GET", "payment_intents", {
    customer: renewal.customerId,
    limit: 100,
  });
  const forPeriod = attempts.filter(
    (attempt) =>
      attempt.metadata?.renewalOf === renewal.periodEnd &&
      attempt.metadata?.businessId === renewal.businessId,
  );
  if (
    forPeriod.some(
      (attempt) =>
        attempt.status !== "requires_payment_method" &&
        attempt.status !== "canceled",
    )
  ) {
    return "in_flight" as const;
  }
  const attempt = await reserve();
  if (!attempt) return "tried_today" as const;
  try {
    await stripe(
      env,
      "POST",
      "payment_intents",
      {
        amount: renewal.amountMinor,
        currency: "eur",
        customer: renewal.customerId,
        payment_method: card,
        off_session: "true",
        confirm: "true",
        description: "Higani : renouvellement",
        "metadata[businessId]": renewal.businessId,
        "metadata[renewalOf]": renewal.periodEnd,
      },
      `renewal:${renewal.businessId}:${renewal.periodEnd}:${attempt}`,
    );
    return "charged" as const;
  } catch (error) {
    // A declined card (402): Stripe sends payment_intent.payment_failed.
    if (error instanceof StripeError && error.status === 402) {
      return "declined" as const;
    }
    throw error;
  }
}
