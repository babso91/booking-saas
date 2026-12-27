import { sendQuoteAcceptedEmails } from "@/features/group-quotes/acceptance-email";
import { syncStripeSubscriptions } from "@/features/platform-billing/sync";
import { sendTrialEmails } from "@/features/platform-billing/trial-email";
import { sendWelcome } from "@/features/platform-billing/welcome";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { getStripeEnv } from "@/lib/env/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { AppSupabaseClient } from "@/lib/supabase/types";

// GET|POST /api/cron/platform — the billing clock: ended cancellations and
// grace periods, lapsed requests, then (with Stripe) her Stripe subscription
// brought in step with her plan (Stripe charges the renewals itself), and
// the welcome emails to send again. Hourly at deploy,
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
  let stripe: Record<string, number> = {};
  if (env) {
    try {
      stripe = await syncStripeSubscriptions(env, service, null);
    } catch {
      console.error("Stripe subscriptions unreadable.");
      return Response.json({ error: "internal" }, { status: 500 });
    }
  }
  // Welcomes whose delivery failed earlier, sent again.
  let welcomes = 0;
  try {
    welcomes = await sendWelcome(service, null);
  } catch {
    console.error("Welcome emails not sent.");
  }
  // Quotes (20261230100000): emails to send again, then the 12-month purge.
  let quoteEmails = 0;
  try {
    quoteEmails = await sendQuoteAcceptedEmails(service, null);
  } catch {
    console.error("Quote acceptance emails not sent.");
  }
  const purge = await (
    service.rpc as unknown as (f: string) => Promise<{ error: unknown }>
  ).call(service, "group_quotes_purge");
  if (purge.error) console.error("Quotes purge failed.");
  let trials = 0;
  try {
    trials = await sendTrialEmails(service);
  } catch {
    console.error("Trial emails not sent.");
  }
  return Response.json({ data, stripe, welcomes, quoteEmails, trials });
}

export const GET = handle;
export const POST = handle;
