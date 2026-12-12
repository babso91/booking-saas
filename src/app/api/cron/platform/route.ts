import {
  chargeRenewal,
  isDefinitiveRefusal,
  type DueRenewal,
} from "@/features/platform-billing/stripe";
import { sendWelcome } from "@/features/platform-billing/welcome";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { getStripeEnv } from "@/lib/env/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { AppSupabaseClient } from "@/lib/supabase/types";

// GET|POST /api/cron/platform — the billing clock: ended cancellations and
// grace periods, scheduled changes that need no payment, then (with Stripe)
// the renewals due, charged on her saved card, and the welcome emails to
// send again. Hourly at deploy,
// `Authorization: Bearer $CRON_SECRET`. See docs/PLATFORM_BILLING_CONTRACT.md.
export const dynamic = "force-dynamic";

async function handle(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const service = createAdminSupabaseClient() as AppSupabaseClient;
  const { data, error } = await service.rpc("platform_run_due");
  if (error) {
    console.error("Platform clock failed.");
    return Response.json({ error: "internal" }, { status: 500 });
  }
  const env = getStripeEnv();
  const renewals: Record<string, number> = {};
  if (env) {
    const due = await service.rpc("platform_due_renewals" as never);
    if (due.error) {
      console.error("Platform renewals unreadable.");
      return Response.json({ error: "internal" }, { status: 500 });
    }
    for (const renewal of (due.data ?? []) as unknown as DueRenewal[]) {
      let outcome: string;
      try {
        outcome = await chargeRenewal(env, renewal, async () => {
          const reserved = await service.rpc(
            "platform_reserve_renewal_charge" as never,
            {
              p_business_id: renewal.businessId,
              p_period_end: renewal.periodEnd,
              p_amount_minor: renewal.amountMinor,
            } as never,
          );
          if (reserved.error) throw new Error("renewal_not_reserved");
          return (reserved.data as string | null) ?? null;
        });
      } catch (error) {
        // Refused for good (deleted customer, bad request): no Stripe event
        // will come, so it fails here. Otherwise: retried next hour.
        outcome = isDefinitiveRefusal(error) ? "refused" : "unavailable";
      }
      if (outcome === "no_card" || outcome === "refused") {
        // Nothing charged: her renewal fails, rights kept during the grace
        // (once per period; the clock retries her card daily meanwhile).
        await service.rpc("platform_ingest_event", {
          p_event: {
            eventId: `renewal_${outcome}:${renewal.businessId}:${renewal.periodEnd}`,
            kind: "renewal_failed",
            businessId: renewal.businessId,
            renewalOf: renewal.periodEnd,
            sourceVersion: Math.floor(Date.now() / 1000),
            graceDays: 7,
          },
        });
      }
      renewals[outcome] = (renewals[outcome] ?? 0) + 1;
    }
  }
  // Welcomes whose delivery failed earlier, sent again.
  let welcomes = 0;
  try {
    welcomes = await sendWelcome(service, null);
  } catch {
    console.error("Welcome emails not sent.");
  }
  return Response.json({ data, renewals, welcomes });
}

export const GET = handle;
export const POST = handle;
