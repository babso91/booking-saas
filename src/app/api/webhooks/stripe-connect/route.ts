import { consumeConnect, signedEvent } from "@/features/client-payments/stripe";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
export async function POST(request: Request) {
  const secret = process.env.STRIPE_CONNECT_WEBHOOK_SECRET;
  const key = process.env.STRIPE_CONNECT_SECRET_KEY;
  if (!secret || !key || !/^sk_(live|test)_/.test(key))
    return new Response(null, { status: 503 });
  const event = signedEvent(
    await request.text(),
    request.headers.get("stripe-signature") ?? "",
    secret,
    key.startsWith("sk_live_"),
  );
  if (!event) return new Response(null, { status: 400 });
  try {
    await consumeConnect(createAdminSupabaseClient(), event);
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 500 });
  }
}
