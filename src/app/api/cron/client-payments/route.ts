import { dispatchPayout } from "@/features/client-payments/payouts";
import {
  configuredConnect,
  configuredPlatform,
  configuredRefunds,
  dispatchPayment,
} from "@/features/client-payments/stripe";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { getPublicEnv } from "@/lib/env/public";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
export async function POST(request: Request) {
  if (!isAuthorizedCronRequest(request))
    return new Response(null, { status: 401 });
  try {
    const admin = createAdminSupabaseClient(),
      send = configuredConnect(),
      refundsOf = configuredRefunds();
    let processed = 0;
    while (processed < 5 && (await dispatchPayment(admin, send, refundsOf)))
      processed++;
    // Refunds first: what they take back is not paid out.
    const stripe = configuredPlatform(getPublicEnv().NEXT_PUBLIC_APP_URL);
    let accounts = 0;
    while (accounts < 5 && (await dispatchPayout(admin, stripe))) accounts++;
    return Response.json({ processed, accounts });
  } catch {
    return new Response(null, { status: 503 });
  }
}
export const GET = POST;
