import type { NextRequest } from "next/server";

import { loadIcalFeedByToken } from "@/features/ical-feed/data/ical";
import { buildIcalCalendarFeed } from "@/features/ical-feed/lib/ical-builder";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { AppSupabaseClient } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

// GET /api/calendar/ical/[token]
// Serves an RFC 5545 text/calendar feed for Apple Calendar (iCloud) & Outlook.
export async function GET(
  _request: NextRequest,
  ctx: { params: Promise<{ token: string }> },
) {
  try {
    const rawParam = (await ctx.params).token ?? "";
    const token = rawParam.replace(/\.ics$/i, "").trim();

    const adminClient = createAdminSupabaseClient() as AppSupabaseClient;
    const payload = await loadIcalFeedByToken(adminClient, token);

    if (!payload) {
      return new Response("Not Found", { status: 404 });
    }

    const ics = buildIcalCalendarFeed({
      businessName: payload.businessName,
      events: payload.events,
    });

    return new Response(ics, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="higani-agenda.ics"',
        "Cache-Control": "private, no-cache, no-store, must-revalidate",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  } catch {
    return new Response("Internal Server Error", { status: 500 });
  }
}
