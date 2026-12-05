import { billingEventSchema } from "@/features/platform-billing/schemas";
import {
  stripe,
  toBillingEvent,
  verifyStripeSignature,
  type StripeEvent,
} from "@/features/platform-billing/stripe";
import { sendWelcome } from "@/features/platform-billing/welcome";
import { getStripeEnv } from "@/lib/env/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { AppSupabaseClient } from "@/lib/supabase/types";

// POST /api/billing/stripe — Stripe's webhook (docs/PLATFORM_BILLING_CONTRACT.md,
// "Stripe"). Signed with STRIPE_WEBHOOK_SECRET; each event of ours becomes
// the engine's billing event, recorded once by its id. After her first
// payment her card becomes the one of her renewals. 200 acknowledged (also
// for the events we do not use); 400 invalid; 401 bad signature; 503 not
// configured, not stored or her card not saved (Stripe retries).
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const env = getStripeEnv();
  if (!env)
    return Response.json({ error: "billing_unavailable" }, { status: 503 });
  const raw = await request.text();
  if (
    !verifyStripeSignature(
      raw,
      request.headers.get("stripe-signature"),
      env.STRIPE_WEBHOOK_SECRET,
    )
  ) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  let event: StripeEvent;
  try {
    event = JSON.parse(raw) as StripeEvent;
  } catch {
    return Response.json({ error: "invalid" }, { status: 400 });
  }
  const mapped = toBillingEvent(event);
  if (!mapped) return Response.json({ outcome: "not_ours" });
  const parsed = billingEventSchema.safeParse(mapped);
  if (!parsed.success)
    return Response.json({ error: "invalid" }, { status: 400 });

  const service = createAdminSupabaseClient() as AppSupabaseClient;
  const { data, error } = await service.rpc("platform_ingest_event", {
    p_event: parsed.data,
  });
  if (error) {
    console.error("Billing event not stored.");
    return Response.json({ error: "unavailable" }, { status: 503 });
  }
  if (data === "staged" || data === "rejected") {
    // Money that granted nothing (a lapsed change, a period moved): to
    // reconcile by hand in Stripe. No personal data in the log.
    console.error(`Billing event ${parsed.data.kind} ${data}: to reconcile.`);
  }

  // Her card for the renewals, after the event is stored: a retry finds it
  // recorded and only tries the card again.
  try {
    const session = event.data.object;
    if (
      parsed.data.kind === "payment_succeeded" &&
      typeof session.payment_intent === "string" &&
      typeof session.customer === "string"
    ) {
      const intent = await stripe<{
        id: string;
        payment_method: string | null;
      }>(env, "GET", `payment_intents/${session.payment_intent}`);
      if (intent.payment_method) {
        await stripe(env, "POST", `customers/${session.customer}`, {
          "invoice_settings[default_payment_method]": intent.payment_method,
        });
      }
    }
  } catch {
    console.error("Stripe card not saved.");
    return Response.json({ error: "unavailable" }, { status: 503 });
  }

  // Her first payment applied: « Bienvenue dans Higani », once (a replay of
  // this event finds her already welcomed).
  const businessId = event.data.object.metadata?.businessId;
  if (
    parsed.data.kind === "payment_succeeded" &&
    data === "applied" &&
    businessId &&
    UUID.test(businessId)
  ) {
    try {
      await sendWelcome(service, businessId);
    } catch {
      // shortcut: a failed welcome is not retried (the payment is applied;
      // a 503 here would hold back every other event), add a retry from the
      // clock if it happens.
      console.error("Welcome email not sent.");
    }
  }
  return Response.json({ outcome: data });
}
