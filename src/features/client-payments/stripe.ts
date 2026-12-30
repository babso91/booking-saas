import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { AppException } from "@/lib/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";
import { databaseException } from "@/lib/supabase/errors";
import {
  balanceSchema,
  holdSchema,
  type BalanceCheckoutDto,
  type CheckoutDto,
  type CheckoutInput,
} from "./contracts";
import { platform, STRIPE_VERSION } from "./stripe-api";

export function connectTransport(key: string, http: typeof fetch = fetch) {
  return async (
    account: string,
    path:
      | "customers"
      | "payment_intents"
      | "setup_intents"
      | "refunds"
      | `${"payment_intents" | "setup_intents"}/${string}/cancel`,
    id: string,
    fields: Record<string, string>,
  ) => {
    const response = await http("https://api.stripe.com/v1/" + path, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: "Bearer " + key,
        "Stripe-Version": STRIPE_VERSION,
        "Stripe-Account": account,
        "Content-Type": "application/x-www-form-urlencoded",
        "Idempotency-Key": "higani:connect:" + id,
      },
      body: new URLSearchParams(fields),
    });
    if (!response.ok) throw new AppException("booking_unavailable");
    return z
      .object({
        id: z.string(),
        client_secret: z.string().nullable().optional(),
        status: z.string().optional(),
      })
      .parse(await response.json());
  };
}
const refundsSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      amount: z.int(),
      status: z.string().nullable(),
      metadata: z.record(z.string(), z.string()).nullish(),
    }),
  ),
});
/** What Stripe already returned of a payment, read before asking again. */
export function refundsReader(key: string, http: typeof fetch = fetch) {
  return async (account: string, intent: string) => {
    const query = new URLSearchParams({ payment_intent: intent, limit: "100" });
    const response = await http(`https://api.stripe.com/v1/refunds?${query}`, {
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: "Bearer " + key,
        "Stripe-Version": STRIPE_VERSION,
        "Stripe-Account": account,
      },
    });
    if (!response.ok) throw new AppException("booking_unavailable");
    return refundsSchema.parse(await response.json()).data;
  };
}
function connectKey() {
  const key = process.env.STRIPE_CONNECT_SECRET_KEY;
  if (!key || !/^sk_(live|test)_/.test(key))
    throw new AppException("booking_unavailable");
  return key;
}
/** Whether this server can reach Stripe for the pros' accounts at all. */
export function connectAvailable() {
  try {
    return Boolean(connectKey());
  } catch {
    return false;
  }
}
export const configuredConnect = () => connectTransport(connectKey());
export const configuredPlatform = (origin: string) =>
  platform(connectKey(), origin);
export const configuredRefunds = () => refundsReader(connectKey());
type Transport = ReturnType<typeof connectTransport>;
/**
 * Higani's margin on what is paid online: 0.5 %, to the nearest cent. Stripe
 * takes its own fees apart, from the pro too. SQL refuses more than 5 %.
 */
const platformFee = (cents: number) => String(Math.round(cents / 200));
export async function beginCheckout(
  admin: AppSupabaseClient,
  input: CheckoutInput,
  ip: string,
  send: Transport,
): Promise<CheckoutDto> {
  const { data, error } = await admin.rpc("client_checkout_start", {
    p_booking: input.booking,
    p_ip: ip,
    p_revision: input.revision,
    p_accepted_cents: input.acceptedCents,
  });
  if (error) throw databaseException(error);
  const h = holdSchema.parse(data);
  const meta = { "metadata[checkout]": h.checkoutId };
  const customer =
    h.mode === "card_hold"
      ? (await send(h.account, "customers", h.checkoutId + ":customer", meta))
          .id
      : undefined;
  const intent = customer
    ? await send(h.account, "setup_intents", h.checkoutId + ":setup", {
        ...meta,
        customer,
        usage: "off_session",
        "allowed_payment_method_types[]": "card",
      })
    : await send(h.account, "payment_intents", h.checkoutId + ":deposit", {
        ...meta,
        amount: String(h.amount),
        currency: "eur",
        application_fee_amount: platformFee(h.amount),
        "allowed_payment_method_types[]": "card",
      });
  if (!intent.client_secret) throw new AppException("booking_unavailable");
  const binding = await admin.rpc("client_checkout_bind", {
    p_id: h.checkoutId,
    p_account: h.account,
    p_intent: intent.id,
    p_customer: customer,
  });
  if (binding.error || binding.data !== true)
    throw new AppException("slot_unavailable");
  return { ...h, clientSecret: intent.client_secret };
}

const releaseSchema = z.object({
  released: z.boolean(),
  account: z.string(),
  intent: z.string().nullable(),
});
/**
 * A checkout given up: its slot is free at once. False when her card went
 * through, or may have: the slot stays hers and the signed event decides.
 */
export async function releaseCheckout(
  admin: AppSupabaseClient,
  ids: { checkoutId: string; requestId: string },
  send: Transport,
): Promise<boolean> {
  const release = async (cancelled: boolean) => {
    const { data, error } = await admin.rpc("client_checkout_release", {
      p_id: ids.checkoutId,
      p_request_id: ids.requestId,
      p_cancelled: cancelled,
    });
    if (error) throw databaseException(error);
    if (!data) throw new AppException("not_found");
    return releaseSchema.parse(data);
  };
  const { released, account, intent } = await release(false);
  if (released || !intent) return released;
  const kind = intent.startsWith("seti_") ? "setup_intents" : "payment_intents";
  try {
    const { status } = await send(
      account,
      `${kind}/${intent}/cancel`,
      ids.checkoutId + ":cancel",
      {},
    );
    if (status !== "canceled") return false;
  } catch {
    return false;
  }
  return (await release(true)).released;
}

/** The rest of a visit, for the customer signed in to her own space. */
export async function beginBalance(
  admin: AppSupabaseClient,
  token: string,
  businessId: string,
  appointmentId: string,
  acceptedCents: number,
  send: Transport,
): Promise<BalanceCheckoutDto> {
  const { data, error } = await admin.rpc("client_hub_balance_start", {
    p_session_token: token,
    p_business_id: businessId,
    p_appointment_id: appointmentId,
    p_accepted_cents: acceptedCents,
  });
  if (error) throw databaseException(error);
  const b = balanceSchema.parse(data);
  const intent = await send(
    b.account,
    "payment_intents",
    b.paymentId + ":balance",
    {
      "metadata[balance]": b.paymentId,
      amount: String(b.amount),
      currency: "eur",
      application_fee_amount: platformFee(b.amount),
      "allowed_payment_method_types[]": "card",
    },
  );
  if (!intent.client_secret) throw new AppException("booking_unavailable");
  const binding = await admin.rpc("client_balance_bind", {
    p_id: b.paymentId,
    p_account: b.account,
    p_intent: intent.id,
  });
  if (binding.error || binding.data !== true)
    throw new AppException("stale_payment");
  return { ...b, clientSecret: intent.client_secret };
}

const envelope = z.object({
  id: z.string().min(1),
  type: z.string(),
  account: z.string().optional(),
  livemode: z.boolean(),
  data: z.object({ object: z.record(z.string(), z.json()) }),
});
export function signedEvent(
  body: string,
  header: string,
  secret: string,
  live: boolean,
  now = Date.now(),
) {
  const fields = header.split(",").map((s) => s.trim());
  const t = fields.find((s) => s.startsWith("t="))?.slice(2);
  if (
    !secret ||
    !t ||
    !/^\d+$/.test(t) ||
    Math.abs(now / 1000 - Number(t)) > 300
  )
    return null;
  const digest = createHmac("sha256", secret)
    .update(t + "." + body)
    .digest();
  if (
    !fields.some(
      (s) =>
        /^v1=[a-f0-9]{64}$/.test(s) &&
        timingSafeEqual(digest, Buffer.from(s.slice(3), "hex")),
    )
  )
    return null;
  try {
    const e = envelope.parse(JSON.parse(body));
    return e.livemode === live ? e : null;
  } catch {
    return null;
  }
}

export async function consumeConnect(
  admin: AppSupabaseClient,
  e: NonNullable<ReturnType<typeof signedEvent>>,
) {
  const obj = e.data.object;
  if (e.account && e.type.startsWith("refund.") && obj.object === "refund") {
    const { data, error } = await admin.rpc("client_refund_event", {
      p_account: e.account,
      p_object: obj,
    });
    if (error) throw new AppException("internal");
    return data;
  }
  const meta = z
    .union([z.object({ checkout: z.uuid() }), z.object({ balance: z.uuid() })])
    .safeParse(obj.metadata);
  if (
    !e.account ||
    !meta.success ||
    !["setup_intent", "payment_intent"].includes(String(obj.object)) ||
    e.type !== obj.object + ".succeeded"
  )
    return "ignored";
  const signed = {
    p_account: e.account,
    p_event: e.id,
    p_object: { ...obj, livemode: e.livemode },
  };
  const { data, error } = await ("checkout" in meta.data
    ? admin.rpc("client_checkout_confirm", {
        ...signed,
        p_id: meta.data.checkout,
      })
    : admin.rpc("client_balance_confirm", {
        ...signed,
        p_id: meta.data.balance,
      }));
  if (error) throw new AppException("internal");
  return data;
}

const work = z.object({
  checkoutId: z.uuid(),
  action: z.enum(["refund", "charge"]),
  account: holdSchema.shape.account,
  amount: z.int().positive(),
  intent: z.string(),
  customer: z.string().nullable(),
  method: z.string().nullable(),
  /** How many times the professional asked for this refund again. */
  tries: z.int().default(0),
});
export async function dispatchPayment(
  admin: AppSupabaseClient,
  send: Transport,
  refundsOf?: ReturnType<typeof refundsReader>,
) {
  const job = await admin.rpc("client_payment_claim");
  if (job.error) throw new AppException("internal");
  if (!job.data) return false;
  const j = work.parse(job.data);
  const meta = {
    "metadata[client_payment]": j.checkoutId,
    amount: String(j.amount),
  };
  let request: Parameters<Transport>;
  if (j.action === "refund") {
    request = [
      j.account,
      "refunds",
      j.checkoutId + ":refund" + (j.tries ? ":" + j.tries : ""),
      {
        ...meta,
        payment_intent: j.intent,
        // Higani's margin goes back too, in proportion. Under one euro there
        // is none, and Stripe refuses the whole refund if asked for it.
        ...(platformFee(j.amount) !== "0" && {
          refund_application_fee: "true",
        }),
      },
    ];
  } else {
    if (!j.customer || !j.method) throw new AppException("internal");
    request = [
      j.account,
      "payment_intents",
      j.checkoutId + ":fee",
      {
        ...meta,
        customer: j.customer,
        payment_method: j.method,
        off_session: "true",
        confirm: "true",
        currency: "eur",
        application_fee_amount: platformFee(j.amount),
        "allowed_payment_method_types[]": "card",
      },
    ];
  }
  let result;
  try {
    if (j.tries) {
      // Asked again: what Stripe already returned is never returned twice.
      if (!refundsOf) throw new AppException("internal");
      const made = (await refundsOf(j.account, j.intent)).filter(
        ({ status }) => status !== "failed" && status !== "canceled",
      );
      const total = made.reduce((sum, { amount }) => sum + amount, 0);
      result =
        made.find((r) => r.metadata?.client_payment === j.checkoutId) ??
        (total >= j.amount ? made[0] : undefined);
    }
    result ??= await send(...request);
  } catch {
    // Refused or uncertain outcome: reconcile manually, never auto-replay.
    result = null;
  }
  const settled = await admin.rpc("client_payment_settle", {
    p_id: j.checkoutId,
    // SQL accepts NULL for an unknown reference. Generated RPC types omit nullability.
    p_ref: (result?.id ?? null) as string,
    // A refund the balance cannot cover yet waits at Stripe, up to 45 days:
    // neither done nor refused, its signed event will tell. Null, as above.
    p_success: (j.action === "refund" && result?.status === "pending"
      ? null
      : result?.status === "succeeded") as boolean,
  });
  if (settled.error || !settled.data) throw new AppException("internal");
  return true;
}
