"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { runBusinessAction } from "@/features/businesses/actions/run-business-action";
import { getBusinessContext } from "@/features/businesses/data/business-context";
import {
  cancelScheduledSchema,
  cancellationSchema,
  confirmChangeSchema,
  feedbackSchema,
  quoteChangeSchema,
} from "@/features/platform-billing/schemas";
import {
  createCheckout,
  stripe,
  type CheckoutTarget,
} from "@/features/platform-billing/stripe";
import { syncStripeSubscriptions } from "@/features/platform-billing/sync";
import { getPublicEnv } from "@/lib/env/public";
import { getStripeEnv } from "@/lib/env/server";
import { AppException, toAppError, type ActionResult } from "@/lib/errors";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { databaseException } from "@/lib/supabase/errors";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { AppSupabaseClient } from "@/lib/supabase/types";

// Her SaaS plan and billing (docs/PLATFORM_BILLING_CONTRACT.md). Paid
// through Stripe when its keys are set, simulated otherwise (`simulated` in
// the summary and the quote says which); either way no
// right moves without a verified payment event. Members read; the owner acts.

type Dto = Record<string, unknown>;

async function rpc(client: AppSupabaseClient, fn: string, args: object) {
  const { data, error } = await (
    client.rpc as unknown as (
      f: string,
      a: object,
    ) => Promise<{
      data: unknown;
      error: Parameters<typeof databaseException>[0] | null;
    }>
  )(fn, args);
  if (error) throw databaseException(error);
  return data as Dto;
}

/** The offers on sale (also for the public pricing page). */
export async function listOffersAction(): Promise<ActionResult<Dto>> {
  try {
    const client = await createServerSupabaseClient();
    return { ok: true, data: await rpc(client, "platform_list_offers", {}) };
  } catch (error) {
    if (!(error instanceof AppException) || error.code === "internal") {
      console.error("Offers failed", error);
    }
    return { ok: false, error: toAppError(error) };
  }
}

/** The database cannot know whether Stripe is connected: the server says. */
const withMode = async (dto: Promise<Dto>) => ({
  ...(await dto),
  simulated: getStripeEnv() === null,
});

export async function getBillingSummaryAction() {
  return runBusinessAction(z.undefined(), undefined, ({ client, businessId }) =>
    withMode(
      rpc(client, "platform_billing_summary", { p_business_id: businessId }),
    ),
  );
}

export async function quotePlanChangeAction(input: unknown) {
  return runBusinessAction(
    quoteChangeSchema,
    input,
    ({ client, businessId }, data) =>
      withMode(
        rpc(client, "platform_quote_change", {
          p_business_id: businessId,
          p_target_plan: data.targetPlan,
          p_target_cadence: data.targetCadence,
          p_expected_revision: data.expectedSubscriptionRevision,
          p_promo_code: data.promoCode ?? null,
        }),
      ),
  );
}

/**
 * After her change: her Stripe subscription follows (a downgrade's renewal
 * price, a cancellation). Best effort: the hourly clock catches up.
 */
async function followInStripe(result: ActionResult<unknown>) {
  const env = getStripeEnv();
  if (!result.ok || !env) return;
  try {
    const { businessId } = await getBusinessContext(
      await createServerSupabaseClient(),
    );
    await syncStripeSubscriptions(
      env,
      createAdminSupabaseClient() as AppSupabaseClient,
      businessId,
    );
  } catch {
    console.error("Stripe subscription not synced; the clock retries.");
  }
}

export async function confirmPlanChangeAction(input: unknown) {
  const result = await runBusinessAction(
    confirmChangeSchema,
    input,
    ({ client, businessId }, data) =>
      rpc(client, "platform_confirm_change", {
        p_business_id: businessId,
        p_quote_id: data.quoteId,
        p_expected_revision: data.expectedRevision,
        p_operation_id: data.operationId,
      }),
  );
  if (result.ok) revalidatePath("/app", "layout");
  await followInStripe(result);
  return result;
}

export async function cancelScheduledChangeAction(input: unknown) {
  const result = await runBusinessAction(
    cancelScheduledSchema,
    input,
    ({ client, businessId }, data) =>
      rpc(client, "platform_cancel_scheduled", {
        p_business_id: businessId,
        p_command_id: data.commandId,
        p_operation_id: data.operationId,
      }),
  );
  if (result.ok) revalidatePath("/app", "layout");
  await followInStripe(result);
  return result;
}

export async function requestCancellationAction(input: unknown) {
  const result = await runBusinessAction(
    cancellationSchema,
    input,
    ({ client, businessId }, data) =>
      rpc(client, "platform_request_cancellation", {
        p_business_id: businessId,
        p_expected_revision: data.expectedRevision,
        p_operation_id: data.operationId,
      }),
  );
  if (result.ok) revalidatePath("/app", "layout");
  await followInStripe(result);
  return result;
}

export async function undoCancellationAction(input: unknown) {
  const result = await runBusinessAction(
    cancellationSchema,
    input,
    ({ client, businessId }, data) =>
      rpc(client, "platform_undo_cancellation", {
        p_business_id: businessId,
        p_expected_revision: data.expectedRevision,
        p_operation_id: data.operationId,
      }),
  );
  if (result.ok) revalidatePath("/app", "layout");
  await followInStripe(result);
  return result;
}

/** The end of the trial, or the reason for leaving. The owner only. */
export async function giveFeedbackAction(input: unknown) {
  return runBusinessAction(
    feedbackSchema,
    input,
    async ({ client, businessId }, data) => {
      await rpc(client, "platform_give_feedback", {
        p_business_id: businessId,
        p_kind: data.kind,
        p_answer: data.answer ?? null,
        p_liked: data.kind === "trial" ? (data.liked ?? null) : null,
        p_disliked: data.kind === "trial" ? (data.disliked ?? null) : null,
        p_note: data.note ?? null,
      });
      return null;
    },
  );
}

export async function listInvoicesAction() {
  return runBusinessAction(z.undefined(), undefined, ({ client, businessId }) =>
    rpc(client, "platform_list_invoices", { p_business_id: businessId }),
  );
}

function stripeOrUnavailable() {
  const env = getStripeEnv();
  if (!env) throw new AppException("billing_unavailable");
  return env;
}

/** Her Stripe customer, created once and linked to her business. */
async function stripeCustomer(
  env: NonNullable<ReturnType<typeof getStripeEnv>>,
  businessId: string,
  known: string | null,
) {
  if (known) return known;
  const created = await stripe(
    env,
    "POST",
    "customers",
    { "metadata[businessId]": businessId },
    `customer:${businessId}`,
  );
  const service = createAdminSupabaseClient() as AppSupabaseClient;
  const linked = await rpc(service, "platform_link_stripe_customer", {
    p_business_id: businessId,
    p_customer_id: created.id,
  });
  return linked as unknown as string;
}

/**
 * The payment page of her change waiting for its payment (after
 * `confirmPlanChangeAction` answered `requested`). The owner only.
 */
export async function startPaymentAction(input: unknown) {
  return runBusinessAction(
    z.object({ commandId: z.uuid() }),
    input,
    async ({ client, businessId }, data) => {
      const env = stripeOrUnavailable();
      const target = (await rpc(client, "platform_checkout_target", {
        p_business_id: businessId,
        p_command_id: data.commandId,
      })) as unknown as CheckoutTarget;
      const customerId = await stripeCustomer(
        env,
        businessId,
        target.customerId,
      );
      const url = await createCheckout(
        env,
        businessId,
        target,
        customerId,
        getPublicEnv().NEXT_PUBLIC_APP_URL,
      );
      return { url };
    },
  );
}

/** Stripe's page to change her saved card, once she has paid. The owner only. */
export async function openBillingPortalAction() {
  return runBusinessAction(
    z.undefined(),
    undefined,
    async ({ client, businessId }) => {
      const env = stripeOrUnavailable();
      const customerId = (await rpc(client, "platform_stripe_customer", {
        p_business_id: businessId,
      })) as unknown as string | null;
      if (!customerId) throw new AppException("billing_unavailable");
      const session = await stripe<{ id: string; url: string }>(
        env,
        "POST",
        "billing_portal/sessions",
        {
          customer: customerId,
          locale: "fr",
          return_url: `${getPublicEnv().NEXT_PUBLIC_APP_URL}/app/abonnement`,
        },
      );
      return { url: session.url };
    },
  );
}

/**
 * Her saved card for the receipt, read live from Stripe (never stored here):
 * `{ brand, last4 }`, or null without Stripe, payment or card. The owner only.
 */
export async function getPaymentCardAction() {
  return runBusinessAction(
    z.undefined(),
    undefined,
    async ({ client, businessId }) => {
      const env = getStripeEnv();
      if (!env) return null;
      const customerId = (await rpc(client, "platform_stripe_customer", {
        p_business_id: businessId,
      })) as unknown as string | null;
      if (!customerId) return null;
      const customer = await stripe<{
        id: string;
        invoice_settings?: {
          default_payment_method?: {
            card?: { brand?: string; last4?: string };
          } | null;
        };
      }>(env, "GET", `customers/${customerId}`, {
        "expand[]": "invoice_settings.default_payment_method",
      });
      // Else her latest subscription's (Checkout sets it there).
      let card = customer.invoice_settings?.default_payment_method?.card;
      if (!card) {
        const subscriptions = await stripe<{
          data: { default_payment_method?: { card?: typeof card } | null }[];
        }>(env, "GET", "subscriptions", {
          customer: customerId,
          limit: 1,
          "expand[]": "data.default_payment_method",
        });
        card = subscriptions.data[0]?.default_payment_method?.card;
      }
      return card?.brand && card.last4
        ? { brand: card.brand, last4: card.last4 }
        : null;
    },
  );
}
