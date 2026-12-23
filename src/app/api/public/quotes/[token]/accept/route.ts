import type { NextRequest } from "next/server";

import { kickQuoteAcceptedEmail } from "@/features/group-quotes/acceptance-email";
import { acceptPublicGroupQuote } from "@/features/group-quotes/data";
import { trustedClientIp } from "@/lib/client-identity";
import { AppException } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { AppSupabaseClient } from "@/lib/supabase/types";

function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(
  request: NextRequest,
  ctx: RouteContext<"/api/public/quotes/[token]/accept">,
) {
  try {
    if (!isSameOrigin(request)) {
      throw new AppException("forbidden");
    }
    const { token } = await ctx.params;
    const clientIp = trustedClientIp(request);
    const service = createAdminSupabaseClient() as AppSupabaseClient;
    const quote = await acceptPublicGroupQuote(service, token, clientIp);
    kickQuoteAcceptedEmail(service, quote.id);
    return jsonOk(quote);
  } catch (error) {
    return jsonError(error);
  }
}
