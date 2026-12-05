import "server-only";

import { welcomeEmail } from "@/features/platform-billing/welcome-email";
import { getEmailTransport } from "@/features/notifications/transport";
import { EmailTransportError } from "@/features/notifications/transport/types";
import { getPublicEnv } from "@/lib/env/public";
import type { AppSupabaseClient } from "@/lib/supabase/types";

type Rpc = (f: string, a: object) => Promise<{ data: unknown; error: unknown }>;

/**
 * « Bienvenue dans Higani », once per business, after her first payment was
 * applied: for this business (the webhook), or every one waiting (null, the
 * clock). Each is claimed before sending (one sender at a time; a claim
 * left by a stopped process expires), then settled: sent, refused or
 * unconfirmed is never resent, a delivery that may succeed later is
 * retried by the clock. Answers how many were sent.
 */
export async function sendWelcome(
  service: AppSupabaseClient,
  businessId: string | null,
) {
  const email = getEmailTransport();
  if (!email) return 0;
  const rpc = service.rpc.bind(service) as unknown as Rpc;
  const claimed = await rpc("platform_claim_welcome", {
    p_business_id: businessId,
  });
  if (claimed.error) throw new Error("welcome_claim_failed");

  const appUrl = getPublicEnv().NEXT_PUBLIC_APP_URL;
  const fill = (s: string) =>
    s
      .replaceAll("{{appUrl}}", appUrl)
      .replaceAll("{{gifUrl}}", `${appUrl}/email/bienvenue-higani.gif`);
  let sent = 0;
  for (const row of claimed.data as {
    business_id: string;
    claimed_at: string;
    email: string | null;
  }[]) {
    let delivered = true;
    if (row.email) {
      try {
        await email.transport.send(
          {
            to: row.email,
            from: email.from,
            subject: welcomeEmail.subject,
            text: fill(welcomeEmail.text),
            html: fill(welcomeEmail.html),
            idempotencyKey: `welcome:${row.business_id}`,
          },
          AbortSignal.timeout(10_000),
        );
        sent += 1;
      } catch (error) {
        // Refused or unconfirmed: never resent. Otherwise: the clock retries.
        delivered =
          error instanceof EmailTransportError && error.outcome !== "retry";
        if (!delivered) console.error("Welcome email to retry.");
      }
    }
    const settled = await rpc("platform_settle_welcome", {
      p_business_id: row.business_id,
      p_claimed_at: row.claimed_at,
      p_sent: delivered,
    });
    // Late: its claim expired and another sender holds it (same key).
    if (settled.error || settled.data !== true) {
      console.error("Welcome settled late.");
    }
  }
  return sent;
}
