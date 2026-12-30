import "server-only";
import { z } from "zod";
import { AppException } from "@/lib/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";
import { refreshAccount } from "./onboarding";
import type { Platform } from "./stripe-api";

const claim = z
  .object({
    businessId: z.uuid(),
    account: z.string(),
    held: z.int().nonnegative(),
  })
  .nullable();
const balance = z.object({
  available: z.array(z.object({ amount: z.int(), currency: z.string() })),
});
/** Under a euro, a line on the pro's bank statement is not worth it. */
const MINIMUM = 100;

/**
 * One account: where it stands, then to the bank what no visit to come may
 * still ask back. False when every account was seen today.
 */
export async function dispatchPayout(
  admin: AppSupabaseClient,
  stripe: Platform,
  now = new Date(),
) {
  const { data, error } = await admin.rpc("client_payout_claim");
  if (error) throw new AppException("internal");
  const job = claim.parse(data);
  if (!job) return false;
  const { businessId, account, held } = job;
  try {
    const { ready } = await refreshAccount(admin, stripe, businessId, account);
    if (!ready) return true;
    const { available } = balance.parse(
      await stripe("v1/balance", { account }),
    );
    const euros = available.find(({ currency }) => currency === "eur");
    const amount = (euros?.amount ?? 0) - held;
    if (amount >= MINIMUM)
      await stripe("v1/payouts", {
        // Once a day at most, even if two passages meet.
        operation: `payout:${account}:${now.toISOString().slice(0, 10)}`,
        body: { amount: String(amount), currency: "eur" },
        account,
      });
  } catch (cause) {
    // The money stays on the pro's balance and is tried again tomorrow.
    console.error("[client-payments] payout_failed", {
      businessId,
      code: cause instanceof AppException ? cause.code : "unexpected",
    });
  }
  return true;
}
