import "server-only";

import { getStripeEnv } from "@/lib/env/server";

import { getBillingSummaryAction } from "./actions";
import { pageStop, type Summary } from "./model";

/** For the owner only, who alone can pay; never holds her pages up. */
export async function readPageStop(role: string) {
  if (role !== "owner") return null;
  const summary = await getBillingSummaryAction().catch(() => null);
  const stop = summary?.ok
    ? pageStop(summary.data as unknown as Summary, Date.now())
    : null;
  if (!stop || getStripeEnv()) return stop;
  // Nothing can be paid yet: no one is pressed to; a stopped page is still said.
  return stop.urgency === "closed"
    ? {
        ...stop,
        text: "Tes rendez-vous, ton agenda et ton fichier restent là. Les abonnements ouvrent bientôt.",
        action: "Voir",
      }
    : null;
}
