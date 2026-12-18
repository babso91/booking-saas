import "server-only";

import type { SmsTransport } from "./transport";

const BREVO_SMS_ENDPOINT = "https://api.brevo.com/v3/transactionalSMS/send";
const REJECTED_WITHOUT_DELIVERY = new Set([400, 401, 403, 404, 422, 429]);

export function brevoSmsTransport(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): SmsTransport {
  return {
    async send(message, signal) {
      // Brevo expects an international number with the country code as digits.
      const response = await fetchImpl(BREVO_SMS_ENDPOINT, {
        method: "POST",
        headers: { "api-key": apiKey, "content-type": "application/json" },
        body: JSON.stringify({
          ...message,
          recipient: message.recipient.slice(1),
          type: "transactional",
        }),
        redirect: "error",
        signal,
      });

      if (!response.ok) {
        // A provider error body may contain the recipient. Never store it.
        await response.body?.cancel().catch(() => undefined);
        return {
          status: REJECTED_WITHOUT_DELIVERY.has(response.status)
            ? "rejected"
            : "unknown",
        };
      }

      const body = (await response.json().catch(() => null)) as {
        messageId?: unknown;
      } | null;
      const id = body?.messageId;
      return {
        status: "sent",
        providerMessageId:
          typeof id === "string" || Number.isSafeInteger(id)
            ? String(id)
            : null,
      };
    },
  };
}

export function configuredBrevoSmsTransport() {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  return process.env.SMS_TRANSPORT === "brevo" && apiKey
    ? brevoSmsTransport(apiKey)
    : null;
}
