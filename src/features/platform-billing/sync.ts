import "server-only";

import { alertToReconcile } from "@/features/platform-billing/alert";
import {
  syncSubscription,
  type StripeSubscriptionTarget,
} from "@/features/platform-billing/stripe";
import type { StripeEnv } from "@/lib/env/server";
import type { AppSupabaseClient } from "@/lib/supabase/types";

/** What her Stripe subscriptions must say (one business, or all). */
export async function stripeTargets(
  service: AppSupabaseClient,
  businessId: string | null,
) {
  const { data, error } = await service.rpc(
    "platform_stripe_subscriptions" as never,
    { p_business_id: businessId } as never,
  );
  if (error) throw new Error("stripe_subscriptions_unreadable");
  return (data ?? []) as unknown as StripeSubscriptionTarget[];
}

/**
 * Her Stripe subscriptions (one business, or all for the clock) brought in
 * step with her plan. Her plan read again after each write: one that moved
 * meanwhile (another run wrote an older state last) is synced again.
 * Answers how many ended in each state; throws when the list is unreadable,
 * or, for one business, when Stripe was. One business failing never stops
 * the others: it is counted `unavailable` and the next run retries.
 * shortcut: one Stripe read per subscription and run, fine for a few
 * hundred pros; past that, sync from customer.subscription.* events.
 */
export async function syncStripeSubscriptions(
  env: StripeEnv,
  service: AppSupabaseClient,
  businessId: string | null,
) {
  const outcomes: Record<string, number> = {};
  const toReconcile: string[] = [];
  for (let target of await stripeTargets(service, businessId)) {
    let outcome = "unavailable";
    try {
      for (let pass = 0; pass < 3; pass++) {
        outcome = await syncSubscription(env, target, async (id) => {
          const forgot = await service.rpc(
            "platform_forget_stripe_subscription" as never,
            {
              p_business_id: target.businessId,
              p_subscription_id: id,
            } as never,
          );
          if (forgot.error) throw new Error("not_forgotten");
        });
        const [now] = await stripeTargets(service, target.businessId);
        if (!now || now.revision === target.revision) break;
        target = now;
      }
    } catch {
      outcome = "unavailable";
    }
    if (outcome === "to_reconcile") {
      // Cancelled in Stripe while her plan runs, or ahead of her paid
      // period: no renewal will be granted. No personal data in the log.
      console.error("Stripe subscription out of step: to reconcile.");
      toReconcile.push(target.businessId);
    }
    outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
  }
  // shortcut: stateless, so the hourly clock mails again each run until it is reconciled; keep a sent-at if it gets noisy.
  if (toReconcile.length)
    await alertToReconcile(
      "Abonnement Stripe décalé de sa formule Higani.",
      toReconcile,
    );
  if (businessId && outcomes.unavailable) throw new Error("stripe_unavailable");
  return outcomes;
}
