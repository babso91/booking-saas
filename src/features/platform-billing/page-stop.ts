import "server-only";

import { getBillingSummaryAction } from "./actions";
import { pageStop, type Summary } from "./model";

/** For the owner only, who alone can pay; never holds her pages up. */
export async function readPageStop(role: string) {
  if (role !== "owner") return null;
  const summary = await getBillingSummaryAction().catch(() => null);
  return summary?.ok
    ? pageStop(summary.data as unknown as Summary, Date.now())
    : null;
}
