import "server-only";

import type { AppSupabaseClient } from "@/lib/supabase/types";

import type { ReservedReminder } from "./contracts";
import { finishSmsReminder, reserveSmsReminder, smsCandidates } from "./data";
import type { SmsMessage, SmsOutcome, SmsTransport } from "./transport";

export function reminderMessage(reminder: ReservedReminder): SmsMessage {
  // Keep the entire message in one GSM-7 segment, whatever name a pro chose.
  const business = reminder.businessName
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9 .&'/-]/g, "")
    .trim()
    .slice(0, 40);
  return {
    sender: reminder.sender,
    recipient: reminder.recipient,
    tag: "biz_" + reminder.businessId,
    content:
      "Rappel : votre rendez-vous" +
      (business ? " chez " + business : "") +
      " est prevu le " +
      reminder.localStartsAt +
      ". Contactez votre etablissement si besoin.",
  };
}

export async function runSmsOutbox(
  deps: { admin: AppSupabaseClient; transport: SmsTransport },
  options: { businessId?: string; limit?: number; budgetMs?: number } = {},
) {
  const deadline = Date.now() + (options.budgetMs ?? 42_000);
  const candidates = await smsCandidates(
    deps.admin,
    options.limit ?? 20,
    options.businessId,
  );
  const result = {
    candidates: candidates.length,
    sent: 0,
    rejected: 0,
    unknown: 0,
    skipped: 0,
    recordErrors: 0,
  };

  for (const appointmentId of candidates) {
    if (Date.now() >= deadline) break;
    try {
      const reminder = await reserveSmsReminder(deps.admin, appointmentId);
      if (!reminder) {
        result.skipped += 1;
        continue;
      }

      let outcome: SmsOutcome;
      try {
        outcome = await deps.transport.send(
          reminderMessage(reminder),
          AbortSignal.timeout(8_000),
        );
      } catch {
        // A lost response may follow a paid delivery. Never retry it blindly.
        outcome = { status: "unknown" };
      }

      if (await finishSmsReminder(deps.admin, appointmentId, outcome)) {
        result[outcome.status] += 1;
      } else {
        result.recordErrors += 1;
      }
    } catch {
      // An interrupted reservation remains recorded as possibly charged.
      result.recordErrors += 1;
    }
  }

  return result;
}
