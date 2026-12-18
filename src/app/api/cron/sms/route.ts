import { configuredBrevoSmsTransport } from "@/features/sms/brevo";
import { runSmsOutbox } from "@/features/sms/worker";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function handle(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const transport = configuredBrevoSmsTransport();
  if (!transport) {
    return Response.json({ data: { skipped: "not_configured" } });
  }
  try {
    const data = await runSmsOutbox({
      admin: createAdminSupabaseClient(),
      transport,
    });
    return Response.json({ data });
  } catch {
    return Response.json({ error: "internal" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
