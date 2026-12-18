import { generateDocuments } from "@/features/client-receipts/worker";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(request: Request) {
  if (!isAuthorizedCronRequest(request))
    return new Response(null, { status: 401 });
  try {
    const result = await generateDocuments(createAdminSupabaseClient());
    return Response.json(result, { status: result.failed ? 503 : 200 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
export const GET = POST;
