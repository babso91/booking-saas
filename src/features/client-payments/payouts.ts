import "server-only";
import { z } from "zod";
import { AppException } from "@/lib/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";
import { refreshAccount } from "./onboarding";
import { consumeConnect } from "./stripe";
import type { Platform } from "./stripe-api";

const claim = z
  .object({
    businessId: z.uuid(),
    account: z.string(),
    held: z.int().nonnegative(),
    unheard: z.array(z.string()),
  })
  .nullable();
const balance = z.object({
  available: z.array(z.object({ amount: z.int(), currency: z.string() })),
});
const payments = z.object({
  has_more: z.boolean(),
  data: z.array(
    z
      .object({
        id: z.string(),
        status: z.string(),
        amount: z.int(),
        livemode: z.boolean(),
      })
      .catchall(z.json()),
  ),
});
/** A day more than SQL looks back: a payment is asked for after its hold. */
const WINDOW = 31 * 24 * 3600;

/**
 * Payments that went through while their signed event never came: booked or
 * sent back now, as the event would have. What they add to hold today.
 */
async function hearLostPayments(
  admin: AppSupabaseClient,
  stripe: Platform,
  account: string,
  unheard: string[],
  now: Date,
) {
  const missing = new Set(unheard);
  let held = 0;
  let after = "";
  while (missing.size) {
    const since = Math.floor(now.getTime() / 1000) - WINDOW;
    const page = payments.parse(
      await stripe(
        `v1/payment_intents?limit=100&created[gte]=${since}${after}`,
        { account },
      ),
    );
    for (const paid of page.data) {
      if (!missing.delete(paid.id) || paid.status !== "succeeded") continue;
      const state = await consumeConnect(admin, {
        id: "found:" + paid.id,
        type: "payment_intent.succeeded",
        account,
        livemode: paid.livemode,
        data: { object: paid },
      });
      console.error("[client-payments] event_lost", { id: paid.id, state });
      held += paid.amount;
    }
    const last = page.data.at(-1);
    // One of ours that Stripe does not list: nothing is paid out blind.
    if (missing.size && (!page.has_more || !last))
      throw new AppException("internal");
    if (!last) break;
    after = "&starting_after=" + last.id;
  }
  return held;
}

/** Under a euro, a line on the pro's bank statement is not worth it. */
const MINIMUM = 100;
/** Off unless switched on by hand: accounts are followed, no money leaves. */
const payoutsOn = () => process.env.STRIPE_CONNECT_PAYOUTS === "on";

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
  const { businessId, account, held, unheard } = job;
  try {
    const { ready } = await refreshAccount(admin, stripe, businessId, account);
    if (!ready) return true;
    const found = await hearLostPayments(admin, stripe, account, unheard, now);
    const { available } = balance.parse(
      await stripe("v1/balance", { account }),
    );
    const euros = available.find(({ currency }) => currency === "eur");
    const amount = (euros?.amount ?? 0) - held - found;
    if (amount >= MINIMUM && payoutsOn())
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
