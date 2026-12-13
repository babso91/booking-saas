import "server-only";

import {
  syncSubscription,
  type StripeSubscriptionTarget,
} from "@/features/platform-billing/stripe";
import type { StripeEnv } from "@/lib/env/server";
import type { AppSupabaseClient } from "@/lib/supabase/types";

/**
 * Her Stripe subscription (one business, or all for the clock) brought in
 * step with her plan. Answers how many subscriptions ended in each state;
 * throws when the list is unreadable. One business failing never stops the
 * others: it is counted `unavailable` and the next run retries.
 * shortcut: one Stripe read per subscription and run, fine for a few
 * hundred pros; past that, sync from customer.subscription.* events.
 */
export async function syncStripeSubscriptions(
  env: StripeEnv,
  service: AppSupabaseClient,
  businessId: string | null,
) {
  const { data, error } = await service.rpc(
    "platform_stripe_subscriptions" as never,
    { p_business_id: businessId } as never,
  );
  if (error) throw new Error("stripe_subscriptions_unreadable");
  const outcomes: Record<string, number> = {};
  for (const target of (data ?? []) as unknown as StripeSubscriptionTarget[]) {
    let outcome: string;
    try {
      outcome = await syncSubscription(env, target, async () => {
        const forgot = await service.rpc(
          "platform_forget_stripe_subscription" as never,
          {
            p_business_id: target.businessId,
            p_subscription_id: target.subscriptionId,
          } as never,
        );
        if (forgot.error) throw new Error("not_forgotten");
      });
    } catch {
      outcome = "unavailable";
    }
    if (outcome === "to_reconcile") {
      // Cancelled in Stripe while her plan runs: no renewal will come. No
      // personal data in the log.
      console.error(
        "Stripe subscription cancelled outside Higani: to reconcile.",
      );
    }
    outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
  }
  if (businessId && outcomes.unavailable) throw new Error("stripe_unavailable");
  return outcomes;
}
