import { z } from "zod";
import { currentSessionState } from "@/features/auth/data/guards";
import type { BookingNotificationFeed } from "@/features/notifications/pro-bookings";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const limit = 30;
const acknowledge = z.object({ ids: z.array(z.uuid()).min(1).max(limit) });
const headers = { "Cache-Control": "private, no-store" };

function error(status: number) {
  return Response.json(
    { error: "Notifications indisponibles." },
    { status, headers },
  );
}

async function businessFor(request: Request) {
  const session = await currentSessionState();
  return session.status === "ready" &&
    session.business.membershipId === request.headers.get("x-higani-membership")
    ? session.business
    : null;
}

export async function GET(request: Request) {
  try {
    const business = await businessFor(request);
    if (!business) return error(403);
    const client = await createServerSupabaseClient();
    const notifications = () => client.from("pro_booking_notifications");
    const includeItems = new URL(request.url).searchParams.has("feed");
    const [unread, recent] = await Promise.all([
      notifications()
        .select("appointment_id", { count: "exact", head: true })
        .eq("membership_id", business.membershipId)
        .is("read_at", null),
      includeItems
        ? client.rpc("pro_booking_notification_feed", {
            p_membership_id: business.membershipId,
          })
        : null,
    ]);
    if (unread.error || recent?.error) return error(503);
    const feed: BookingNotificationFeed = { unread: unread.count ?? 0 };
    if (recent) {
      feed.items = recent.data.map((row) => ({
        id: row.appointment_id,
        service: row.service,
        startsAt: row.starts_at,
        createdAt: row.created_at,
        read: row.is_read,
      }));
    }
    return Response.json(feed, { headers });
  } catch {
    return error(503);
  }
}

export async function PATCH(request: Request) {
  try {
    const origin = request.headers.get("sec-fetch-site");
    if (origin && origin !== "same-origin") return error(403);
    const business = await businessFor(request);
    if (!business) return error(403);
    const input = acknowledge.safeParse(await request.json().catch(() => null));
    if (!input.success) return error(400);
    const client = await createServerSupabaseClient();
    const { error: failure } = await client
      .from("pro_booking_notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("membership_id", business.membershipId)
      .in("appointment_id", input.data.ids)
      .is("read_at", null);
    return failure ? error(503) : new Response(null, { status: 204, headers });
  } catch {
    return error(503);
  }
}
