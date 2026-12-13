"use server";

import { runBusinessAction } from "@/features/businesses/actions/run-business-action";
import { getEmailTransport } from "@/features/notifications/transport";
import {
  allowReport,
  reportProblemSchema,
  sendProblemReport,
} from "@/features/support/report-problem";
import { getProblemReportTo } from "@/lib/env/server";
import { AppException } from "@/lib/errors";

/**
 * "Signaler un problème" (point 213): `{ message, where? }` is mailed to the
 * operator with who sent it. Answers `{ sent: true }`, or `validation_error`,
 * `rate_limited` (5 an hour), `report_unavailable` (not configured or not sent).
 */
export async function reportProblemAction(input: unknown) {
  return runBusinessAction(
    reportProblemSchema,
    input,
    async ({ client, userId, businessId, role }, report) => {
      if (!allowReport(userId)) throw new AppException("rate_limited");
      const mail = getEmailTransport();
      const to = getProblemReportTo();
      if (!mail || !to) {
        console.error("Problem report refused: delivery is not configured.");
        throw new AppException("report_unavailable");
      }
      const [{ data: user }, { data: business }] = await Promise.all([
        client.auth.getUser(),
        client
          .from("businesses")
          .select("name")
          .eq("id", businessId)
          .maybeSingle(),
      ]);
      try {
        await sendProblemReport(
          mail,
          to,
          {
            userId,
            businessId,
            businessName: business?.name ?? null,
            role,
            email: user.user?.email ?? null,
          },
          report,
        );
      } catch {
        // Never logs the message or the addresses.
        console.error("Problem report could not be sent.");
        throw new AppException("report_unavailable");
      }
      return { sent: true as const };
    },
  );
}
