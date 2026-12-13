import { billingEventSchema } from "@/features/platform-billing/schemas";
import {
  iso,
  stripe,
  toBillingEvent,
  verifyStripeSignature,
  type StripeEvent,
  type Subscription,
} from "@/features/platform-billing/stripe";
import {
  stripeTargets,
  syncStripeSubscriptions,
} from "@/features/platform-billing/sync";
import { sendWelcome } from "@/features/platform-billing/welcome";
import { getStripeEnv } from "@/lib/env/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { AppSupabaseClient } from "@/lib/supabase/types";

// POST /api/billing/stripe — Stripe's webhook (docs/PLATFORM_BILLING_CONTRACT.md,
// "Stripe"). Signed with STRIPE_WEBHOOK_SECRET; each event of ours becomes
// the engine's billing event, recorded once by its id. A paid checkout
// brings her subscription's period and the invoice's PDF; once applied, her
// subscriptions follow her plan, from the engine's state (so a replay only
// does what is missing). 200 acknowledged (also for the events we do not use); 400 invalid;
// 401 bad signature; 503 not configured, not stored, or Stripe unreachable
// (Stripe retries).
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
  const session = event.data.object;
  let subscription: Subscription | null = null;
  if (mapped.kind === "payment_succeeded") {
    // What the checkout event lacks: her subscription's period (a payment
    // that starts one) and the invoice's PDF.
    try {
      if (typeof session.subscription === "string") {
        subscription = await stripe<Subscription>(
          env,
          "GET",
          `subscriptions/${session.subscription}`,
        );
        Object.assign(mapped, {
          subscriptionId: subscription.id,
          periodStart: iso(subscription.current_period_start),
          periodEnd: iso(subscription.current_period_end),
        });
      }
      if (typeof session.invoice === "string") {
        const invoice = await stripe<{
          id: string;
          invoice_pdf?: string | null;
        }>(env, "GET", `invoices/${session.invoice}`);
        if (invoice.invoice_pdf) mapped.pdfUrl = invoice.invoice_pdf;
      }
    } catch {
      console.error("Stripe checkout details unreadable.");
      return Response.json({ error: "unavailable" }, { status: 503 });
    }
  }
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
  const businessId = session.metadata?.businessId;
  const known = businessId && UUID.test(businessId) ? businessId : null;
  try {
    if (data === "staged" || data === "rejected") {
      // Money that granted nothing (a lapsed change, a period moved): to
      // reconcile by hand in Stripe. No personal data in the log.
      console.error(`Billing event ${parsed.data.kind} ${data}: to reconcile.`);
      // A subscription its payment started, granting nothing, must never
      // charge again; never one of hers the engine knows.
      if (subscription && subscription.status !== "canceled") {
        const targets = known ? await stripeTargets(service, known) : [];
        const hers = targets.some(
          (target) =>
            target.subscriptionId === subscription.id ||
            target.replaced.includes(subscription.id),
        );
        if (!hers) {
          await stripe(env, "DELETE", `subscriptions/${subscription.id}`);
        }
      }
    } else if (parsed.data.kind === "payment_succeeded" && data === "applied") {
      // After the event is stored, from the engine's state, so a retry or a
      // late replay only does what is still missing: the subscriptions it
      // replaced cancelled, her renewal price moved (a prorated upgrade).
      if (known) await syncStripeSubscriptions(env, service, known);
      // Her card shown and offered in the portal: her current subscription's,
      // only when she has none, never over one she chose since.
      const customer =
        typeof session.customer === "string" ? session.customer : null;
      const card = subscription?.default_payment_method;
      const current =
        known && subscription
          ? (await stripeTargets(service, known)).some(
              (target) => target.subscriptionId === subscription.id,
            )
          : false;
      if (customer && card && current) {
        const hers = await stripe<{
          id: string;
          invoice_settings?: { default_payment_method?: string | null };
        }>(env, "GET", `customers/${customer}`);
        if (!hers.invoice_settings?.default_payment_method) {
          await stripe(env, "POST", `customers/${customer}`, {
            "invoice_settings[default_payment_method]": card,
          });
        }
      }
    }
  } catch {
    console.error("Stripe subscription not updated.");
    return Response.json({ error: "unavailable" }, { status: 503 });
  }

  // Her first payment applied: « Bienvenue dans Higani », once (a replay of
  // this event finds her already welcomed).
  if (parsed.data.kind === "payment_succeeded" && data === "applied" && known) {
    try {
      await sendWelcome(service, known);
    } catch {
      // The payment is applied; the hourly clock sends a welcome left
      // unsent (a 503 here would hold back every other event).
      console.error("Welcome email not sent.");
    }
  }
  return Response.json({ outcome: data });
}
