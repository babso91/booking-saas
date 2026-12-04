import "server-only";

import { welcomeEmail } from "@/features/platform-billing/welcome-email";
import { getEmailTransport } from "@/features/notifications/transport";
import { EmailTransportError } from "@/features/notifications/transport/types";
import { getPublicEnv } from "@/lib/env/public";
import type { AppSupabaseClient } from "@/lib/supabase/types";

type Rpc = (f: string, a: object) => Promise<{ data: unknown; error: unknown }>;

/**
 * « Bienvenue dans Higani », once per business, after her first payment was
 * applied. Throws only when a retry may deliver it (the webhook answers 503
 * and Stripe retries): a refused or unconfirmed delivery is never resent.
 */
export async function sendWelcome(
  service: AppSupabaseClient,
  businessId: string,
) {
  const email = getEmailTransport();
  if (!email) return "disabled" as const;
  const rpc = service.rpc.bind(service) as unknown as Rpc;
  const due = await rpc("platform_welcome_due", { p_business_id: businessId });
  if (due.error) throw new Error("welcome_due_failed");
  if (typeof due.data !== "string") return "not_due" as const;

  const appUrl = getPublicEnv().NEXT_PUBLIC_APP_URL;
  const fill = (s: string) =>
    s
      .replaceAll("{{appUrl}}", appUrl)
      .replaceAll("{{gifUrl}}", `${appUrl}/email/bienvenue-higani.gif`);
  let outcome: "sent" | "refused" = "sent";
  try {
    await email.transport.send(
      {
        to: due.data,
        from: email.from,
        subject: welcomeEmail.subject,
        text: fill(welcomeEmail.text),
        html: fill(welcomeEmail.html),
        idempotencyKey: `welcome:${businessId}`,
      },
      AbortSignal.timeout(10_000),
    );
  } catch (error) {
    if (!(error instanceof EmailTransportError) || error.outcome === "retry") {
      throw error;
    }
    outcome = "refused";
  }
  const marked = await rpc("platform_mark_welcomed", {
    p_business_id: businessId,
  });
  if (marked.error) throw new Error("welcome_mark_failed");
  return outcome;
}
