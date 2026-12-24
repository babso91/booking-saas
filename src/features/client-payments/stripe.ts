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

export function connectTransport(key: string, http: typeof fetch = fetch) {
  return async (
    account: string,
    path: "customers" | "payment_intents" | "setup_intents" | "refunds",
    id: string,
    fields: Record<string, string>,
  ) => {
    const response = await http("https://api.stripe.com/v1/" + path, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: "Bearer " + key,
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
export function configuredConnect() {
  const key = process.env.STRIPE_CONNECT_SECRET_KEY;
  if (!key || !/^sk_(live|test)_/.test(key))
    throw new AppException("booking_unavailable");
  return connectTransport(key);
}
type Transport = ReturnType<typeof connectTransport>;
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
        "payment_method_types[]": "card",
      })
    : await send(h.account, "payment_intents", h.checkoutId + ":deposit", {
        ...meta,
        amount: String(h.amount),
        currency: "eur",
        application_fee_amount: "0",
        "payment_method_types[]": "card",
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
      application_fee_amount: "0",
      "payment_method_types[]": "card",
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
});
export async function dispatchPayment(
  admin: AppSupabaseClient,
  send: Transport,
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
      j.checkoutId + ":refund",
      {
        ...meta,
        payment_intent: j.intent,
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
        application_fee_amount: "0",
        "payment_method_types[]": "card",
      },
    ];
  }
  let result;
  try {
    result = await send(...request);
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
