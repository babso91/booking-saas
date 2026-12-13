import "server-only";

import { createHash, randomUUID } from "node:crypto";

import { getEmailTransport } from "@/features/notifications/transport";

/**
 * Money or a Stripe subscription out of step with her plan, mailed to the
 * operator (PROBLEM_REPORT_TO, the address of the problem reports): the
 * logs alone are kept an hour. Ids only, no personal data. Best effort:
 * never throws, the log line stays the fallback.
 */
export async function alertToReconcile(
  what: string,
  ids: string[] = [],
  billingEventId?: string,
) {
  try {
    const to = process.env.PROBLEM_REPORT_TO?.trim();
    if (!to) return false;
    const mail = getEmailTransport();
    if (!mail) return false;
    const text = `${what}\n\n${ids.length ? ids.join("\n") : "(sans identifiant)"}\n\nÀ rapprocher à la main dans Stripe (voir docs/PLATFORM_BILLING_CONTRACT.md).\n`;
    await mail.transport.send(
      {
        to,
        from: mail.from,
        subject: "Higani · paiement à rapprocher",
        text,
        html: `<pre>${text.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)}</pre>`,
        // The billing event is the Stripe type and object, stable even when
        // Stripe issues a new delivery id. Scheduled reminders have no event.
        idempotencyKey: billingEventId
          ? `billing-reconcile/${createHash("sha256").update(billingEventId).digest("hex")}`
          : randomUUID(),
      },
      AbortSignal.timeout(10_000),
    );
    return true;
  } catch {
    console.error("Reconcile alert not sent.");
    return false;
  }
}
