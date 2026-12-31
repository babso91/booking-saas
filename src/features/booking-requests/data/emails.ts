import "server-only";

import { after } from "next/server";

import { readEmailLook } from "@/features/notifications/look/data";
import { accountSender } from "@/features/notifications/templates/higani";
import { getEmailTransport } from "@/features/notifications/transport";
import { EmailTransportError } from "@/features/notifications/transport/types";
import { getPublicEnv } from "@/lib/env/public";
import { databaseException } from "@/lib/supabase/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";

import { renderRequestNotice, type RequestNotice } from "../lib/notice";

type Claimed = RequestNotice & {
  request_id: string;
  claimed_at: string;
  business_id: string;
  email: string | null;
};

/** Sends what is due: of this request, or of all (the clock). */
async function sendRequestEmails(
  admin: AppSupabaseClient,
  requestId?: string,
): Promise<number> {
  const configured = getEmailTransport();
  if (!configured) return 0;
  const appUrl = getPublicEnv().NEXT_PUBLIC_APP_URL;
  const { data, error } = await admin.rpc("booking_request_claim_notices", {
    p_request_id: requestId,
  });
  if (error) throw databaseException(error);
  let sent = 0;
  for (const notice of data as Claimed[]) {
    const toPro = notice.kind === "to_answer";
    let done = true;
    if (notice.email) {
      try {
        // Without it, the default model: a look never holds an email back.
        const look = toPro
          ? null
          : await readEmailLook(
              admin,
              { businessId: notice.business_id },
              appUrl,
            ).catch(() => null);
        await configured.transport.send(
          {
            to: notice.email,
            from: toPro ? accountSender(configured.from) : configured.from,
            ...renderRequestNotice(notice, appUrl, look),
            idempotencyKey: `booking-request:${notice.kind}:${notice.request_id}`,
          },
          AbortSignal.timeout(10_000),
        );
        sent += 1;
      } catch (failure) {
        // Refused or unconfirmed: never sent twice. Otherwise the clock retries.
        done =
          failure instanceof EmailTransportError && failure.outcome !== "retry";
        console.error("Booking request email not sent.");
      }
    }
    const settled = await admin.rpc("booking_request_settle_notice", {
      p_request_id: notice.request_id,
      p_kind: notice.kind,
      p_claimed_at: notice.claimed_at,
      p_done: done,
    });
    if (settled.error) console.error("Booking request email not settled.");
  }
  return sent;
}

/** After the answer: a failure here never reaches who asked or replied. */
export function kickRequestEmails(admin: AppSupabaseClient, requestId: string) {
  after(async () => {
    try {
      await sendRequestEmails(admin, requestId);
    } catch {
      console.error("Booking request emails not sent.");
    }
  });
}

/** Every 5 minutes: closes the unanswered requests, sends what is due. */
export async function runRequestClock(admin: AppSupabaseClient) {
  const { error } = await admin.rpc("booking_request_expire");
  if (error) throw databaseException(error);
  return sendRequestEmails(admin);
}
