import {
  configuredConnect,
  configuredRefunds,
  dispatchPayment,
} from "@/features/client-payments/stripe";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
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
    return Response.json({ processed });
  } catch {
    return new Response(null, { status: 503 });
  }
}
export const GET = POST;
