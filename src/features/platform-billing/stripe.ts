import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import type { z } from "zod";

import type { billingEventSchema } from "@/features/platform-billing/schemas";
import type { StripeEnv } from "@/lib/env/server";

// Stripe, the payment rail of her plan (docs/PLATFORM_BILLING_CONTRACT.md,
// "Stripe"). The billing engine quotes and applies; her plan is a Stripe
// subscription that charges, retries and invoices, and its signed events
// become the engine's own (platform_ingest_event).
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

/** One Stripe API call. Throws on a refusal, without the key or the body. */
export async function stripe<T = StripeObject>(
  env: StripeEnv,
  method: "GET" | "POST" | "DELETE",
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

export const iso = (seconds: unknown) =>
  typeof seconds === "number"
    ? new Date(seconds * 1000).toISOString()
    : undefined;

// Events come in the account's API version: before 2025 the subscription
// sits on the invoice and its lines, since then under `parent`. Both are read.
type InvoiceLine = {
  type?: string;
  proration?: boolean;
  subscription?: string | null;
  parent?: {
    type?: string;
    subscription_item_details?: {
      proration?: boolean;
      subscription?: string | null;
    } | null;
  } | null;
  period?: { start?: number; end?: number };
};

/**
 * A Stripe event as the engine's billing event, or null when it is not one
 * of ours. A renewal is the invoice of a new subscription period: it names
 * the period it pays (renewalOf, the end of the one before) and where the
 * new one ends. `sourceVersion` is the event's time: a later event of the
 * same object wins (shortcut: seconds fit the integer column until 2038,
 * move to bigint before). The webhook adds what the event itself lacks
 * (her subscription's period, the invoice's PDF) to a paid checkout.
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
      // A card given during the free trial: nothing due yet.
      if (
        !metadata.commandId ||
        !["paid", "no_payment_required"].includes(
          object.payment_status as string,
        )
      )
        return null;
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
    case "invoice.paid":
    case "invoice.payment_failed": {
      if (object.billing_reason !== "subscription_cycle") return null;
      type Details = {
        metadata?: Record<string, string>;
        subscription?: unknown;
      };
      const parent = (
        object.parent as { subscription_details?: Details } | null
      )?.subscription_details;
      const details =
        parent ?? (object.subscription_details as Details | undefined);
      const businessId = details?.metadata?.businessId;
      const subscriptionId = parent ? parent.subscription : object.subscription;
      if (!businessId || typeof subscriptionId !== "string") return null;
      // Its recurring line, not a proration; none or several: the period
      // stays unreadable and the engine grants nothing (to reconcile).
      const lines = (
        (object.lines as { data?: InvoiceLine[] } | undefined)?.data ?? []
      ).filter((item) => {
        const sub = item.parent?.subscription_item_details;
        return item.parent
          ? item.parent.type === "subscription_item_details" &&
              !!sub &&
              !sub.proration &&
              (sub.subscription ?? subscriptionId) === subscriptionId
          : item.type === "subscription" &&
              !item.proration &&
              (item.subscription ?? subscriptionId) === subscriptionId;
      });
      const line = lines.length === 1 ? lines[0] : undefined;
      const renewalOf = iso(line?.period?.start) ?? "unreadable";
      return event.type === "invoice.paid"
        ? {
            ...base,
            kind: "renewal_succeeded",
            businessId,
            subscriptionId,
            renewalOf,
            periodEnd: iso(line?.period?.end),
            amountMinor: object.amount_paid as number,
            currency,
            pdfUrl:
              typeof object.invoice_pdf === "string"
                ? object.invoice_pdf
                : undefined,
          }
        : {
            ...base,
            kind: "renewal_failed",
            businessId,
            subscriptionId,
            renewalOf,
            // Stripe retries for a week from its first attempt, about an
            // hour after the period's end: the grace outlasts its retries.
            graceDays: 8,
          };
    }
    default:
      return null;
  }
}

const PLAN_NAMES: Record<string, string> = {
  core: "Core",
  signature: "Signature",
};
const INTERVALS: Record<string, string> = {
  monthly: "month",
  yearly: "year",
};

/**
 * Her plan's Stripe product (`higani_core`, `higani_signature`), created at
 * its first use: its name is what her invoices show.
 */
export async function ensureProduct(env: StripeEnv, plan: string) {
  const id = `higani_${plan}`;
  try {
    await stripe(env, "POST", "products", {
      id,
      name: `Higani ${PLAN_NAMES[plan] ?? plan}`,
    });
  } catch (error) {
    if (!(error instanceof StripeError && error.status === 400)) throw error;
    // Already there (resource_already_exists), or a real refusal the next
    // call reports.
  }
  return id;
}

export type CheckoutTarget = {
  commandId: string;
  plan: string;
  cadence: string;
  amountMinor: number;
  currency: string;
  expiresAt: string;
  restartsPeriod: boolean;
  /** The end of the free trial, when the first charge waits for it. */
  trialEnd?: string | null;
  customerId: string | null;
};

/**
 * Her payment page for a change waiting for its payment. A change that
 * starts a period (first payment, new cadence) starts her subscription at
 * that price, with her card for its renewals; a prorated upgrade is paid
 * once, with its invoice. The page closes a minute before the change
 * lapses, so money never arrives for a lapsed change. A second click opens
 * the same page (idempotent per change).
 */
export async function createCheckout(
  env: StripeEnv,
  businessId: string,
  target: CheckoutTarget,
  customerId: string,
  appUrl: string,
) {
  const product = await ensureProduct(env, target.plan);
  const line = {
    "line_items[0][quantity]": 1,
    "line_items[0][price_data][currency]": target.currency.toLowerCase(),
    "line_items[0][price_data][unit_amount]": target.amountMinor,
    "line_items[0][price_data][product]": product,
  };
  const session = await stripe<StripeObject & { url: string }>(
    env,
    "POST",
    "checkout/sessions",
    {
      locale: "fr",
      customer: customerId,
      client_reference_id: target.commandId,
      "payment_method_types[0]": "card",
      ...line,
      ...(target.restartsPeriod
        ? {
            mode: "subscription",
            "line_items[0][price_data][recurring][interval]":
              INTERVALS[target.cadence],
            "subscription_data[metadata][businessId]": businessId,
            "subscription_data[trial_end]": target.trialEnd
              ? Math.floor(new Date(target.trialEnd).getTime() / 1000)
              : undefined,
          }
        : {
            mode: "payment",
            "invoice_creation[enabled]": "true",
            "payment_intent_data[metadata][commandId]": target.commandId,
            "payment_intent_data[metadata][businessId]": businessId,
          }),
      "metadata[commandId]": target.commandId,
      "metadata[businessId]": businessId,
      expires_at: Math.floor(new Date(target.expiresAt).getTime() / 1000) - 60,
      success_url: `${appUrl}/app/abonnement?paiement=ok`,
      cancel_url: `${appUrl}/app/abonnement?paiement=annule`,
    },
    `checkout:${target.commandId}`,
  );
  return session.url;
}

export type StripeSubscriptionTarget = {
  businessId: string;
  subscriptionId: string | null;
  ended: boolean;
  plan: string;
  cadence: string;
  amountMinor: number | null;
  cancelAtPeriodEnd: boolean;
  revision: number;
  periodEnd: string;
  replaced: string[];
};

export type Subscription = StripeObject & {
  status: string;
  cancel_at_period_end: boolean;
  current_period_start: number;
  current_period_end: number;
  default_payment_method?: string | null;
  items: {
    data: {
      id: string;
      price: {
        unit_amount: number | null;
        product: string;
        recurring?: { interval?: string } | null;
      };
    }[];
  };
};

/** Cancels one Stripe subscription of hers, unless already cancelled or gone. */
async function cancelSubscription(env: StripeEnv, id: string) {
  try {
    const current = await stripe<Subscription>(
      env,
      "GET",
      `subscriptions/${id}`,
    );
    if (current.status !== "canceled") {
      await stripe(env, "DELETE", `subscriptions/${id}`);
    }
  } catch (error) {
    if (!(error instanceof StripeError && error.status === 404)) throw error;
  }
}

/**
 * Brings her Stripe subscriptions in step with her plan (platform_stripe_subscriptions):
 * the ones a new subscription replaced are cancelled; her current one takes
 * her next renewal's plan and amount (without proration: the engine already
 * charged an upgrade) and stops at the period's end if she cancelled; an
 * ended plan cancels it. `forget` is called for each subscription Stripe
 * has cancelled. A subscription cancelled in Stripe while her plan runs,
 * or ahead of her paid period, is left to reconcile by hand. Answers what it did to her current one.
 */
export async function syncSubscription(
  env: StripeEnv,
  target: StripeSubscriptionTarget,
  forget: (subscriptionId: string) => Promise<void>,
) {
  for (const id of target.replaced) {
    await cancelSubscription(env, id);
    await forget(id);
  }
  if (!target.subscriptionId) return "replaced" as const;
  const path = `subscriptions/${target.subscriptionId}`;
  let current: Subscription;
  try {
    current = await stripe<Subscription>(env, "GET", path);
  } catch (error) {
    if (!(
      target.ended &&
      error instanceof StripeError &&
      error.status === 404
    )) {
      throw error;
    }
    await forget(target.subscriptionId);
    return "cancelled" as const;
  }
  // Paid in Stripe for a period the engine never granted (a renewal paid
  // too late, or lost): nothing written, nothing cancelled, even once her
  // plan ended; to reconcile. Unpaid, Stripe's period moves on too: not this.
  if (
    current.status === "active" &&
    current.current_period_end * 1000 >
      Date.parse(target.periodEnd) + 86_400_000
  ) {
    return "to_reconcile" as const;
  }
  if (target.ended) {
    if (current.status !== "canceled") await stripe(env, "DELETE", path);
    await forget(target.subscriptionId);
    return "cancelled" as const;
  }
  if (current.status === "canceled") return "to_reconcile" as const;
  const item = current.items.data[0];
  const product = `higani_${target.plan}`;
  const interval = INTERVALS[target.cadence];
  const priceMoves =
    !!item &&
    (item.price.unit_amount !== target.amountMinor ||
      item.price.product !== product ||
      item.price.recurring?.interval !== interval);
  if (
    !priceMoves &&
    current.cancel_at_period_end === target.cancelAtPeriodEnd
  ) {
    return "in_step" as const;
  }
  if (priceMoves) await ensureProduct(env, target.plan);
  await stripe(env, "POST", path, {
    cancel_at_period_end: String(target.cancelAtPeriodEnd),
    ...(priceMoves && item
      ? {
          proration_behavior: "none",
          "items[0][id]": item.id,
          "items[0][price_data][currency]": "eur",
          "items[0][price_data][product]": product,
          "items[0][price_data][unit_amount]": target.amountMinor ?? undefined,
          "items[0][price_data][recurring][interval]": interval,
        }
      : {}),
  });
  return "updated" as const;
}
