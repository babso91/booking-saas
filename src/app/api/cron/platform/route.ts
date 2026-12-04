import {
  chargeRenewal,
  type DueRenewal,
} from "@/features/platform-billing/stripe";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { getStripeEnv } from "@/lib/env/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { AppSupabaseClient } from "@/lib/supabase/types";

// GET|POST /api/cron/platform — the billing clock: ended cancellations and
// grace periods, scheduled changes that need no payment, then (with Stripe)
// the renewals due, charged on her saved card. Hourly at deploy,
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
        outcome = await chargeRenewal(env, renewal);
      } catch {
        outcome = "unavailable";
      }
      if (outcome === "no_card") {
        // Nothing to charge: her renewal fails, rights kept during the grace.
        await service.rpc("platform_ingest_event", {
          p_event: {
            eventId: `renewal_no_card:${renewal.businessId}:${renewal.periodEnd}`,
            kind: "renewal_failed",
            businessId: renewal.businessId,
            sourceVersion: Math.floor(Date.now() / 1000),
            graceDays: 7,
          },
        });
      }
      renewals[outcome] = (renewals[outcome] ?? 0) + 1;
    }
  }
  return Response.json({ data, renewals });
}

export const GET = handle;
export const POST = handle;
