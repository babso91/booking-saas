import "server-only";
import { z } from "zod";
import type { AppSupabaseClient } from "@/lib/supabase/types";
import { AppException } from "@/lib/errors";
import type { ConnectAnswer, ConnectInput } from "./contracts";
import { platform, type Platform } from "./stripe-api";

const accountId = z.string().regex(/^acct_[A-Za-z0-9]+$/);
const bound = z.object({ account: accountId, ready: z.boolean() }).nullable();
const capability = z.object({ status: z.string() }).nullish();
const accountSchema = z.object({
  id: accountId,
  metadata: z.record(z.string(), z.string()).nullish(),
  configuration: z
    .object({
      merchant: z
        .object({
          capabilities: z
            .object({
              card_payments: capability,
              stripe_balance: z.object({ payouts: capability }).nullish(),
            })
            .nullish(),
        })
        .nullish(),
    })
    .nullish(),
  requirements: z
    .object({
      entries: z
        .array(
          z.object({
            description: z.string(),
            awaiting_action_from: z.string(),
            errors: z.array(z.object({ code: z.string() })).nullish(),
            minimum_deadline: z.object({ status: z.string() }).nullish(),
          }),
        )
        .nullish(),
    })
    .nullish(),
});
const DETAILS = "include[0]=configuration.merchant&include[1]=requirements";

/** Where the account stands at Stripe, kept for the bookings to come. */
export async function refreshAccount(
  admin: AppSupabaseClient,
  stripe: Platform,
  businessId: string,
  account: string,
): Promise<ConnectAnswer> {
  const details = accountSchema.parse(
    await stripe(`v2/core/accounts/${account}?${DETAILS}`),
  );
  if (
    details.id !== account ||
    details.metadata?.higani_business !== businessId
  )
    throw new AppException("forbidden");
  const can = details.configuration?.merchant?.capabilities;
  const ready =
    can?.card_payments?.status === "active" &&
    can.stripe_balance?.payouts?.status === "active";
  await admin
    .rpc("client_connect_account", {
      p_business_id: businessId,
      p_account: account,
      p_ready: ready,
    })
    .throwOnError();
  return {
    ready,
    // What Stripe is checking itself is not asked of the professional.
    needs: (details.requirements?.entries ?? [])
      .filter((entry) => entry.awaiting_action_from === "user")
      .map((entry) => ({
        field: entry.description,
        error: entry.errors?.[0]?.code ?? null,
        later: entry.minimum_deadline?.status === "eventually_due",
      })),
  };
}

/**
 * Opens or completes the account, without leaving Higani. Identity and IBAN
 * go from the browser to Stripe: only their one-time tokens come here.
 */
export async function connectAccount(
  admin: AppSupabaseClient,
  businessId: string,
  { accountToken, bankToken }: ConnectInput,
  key: string,
  origin: string,
  http: typeof fetch = fetch,
): Promise<ConnectAnswer> {
  const stripe = platform(key, origin, http);
  const { data } = await admin
    .rpc("client_connect_account", { p_business_id: businessId })
    .throwOnError();
  const current = bound.parse(data);
  let account = current?.account;
  if (!account) {
    if (!accountToken) return { ready: false, needs: [] };
    // An answer lost, then a new token: an empty account may stay at Stripe.
    account = z.object({ id: accountId }).parse(
      await stripe("v2/core/accounts", {
        operation: `account:${businessId}:${accountToken}`,
        body: {
          account_token: accountToken,
          dashboard: "none",
          identity: { country: "FR" },
          configuration: {
            merchant: {
              // Personal services of any kind: Higani is for every trade.
              mcc: "7299",
              capabilities: { card_payments: { requested: true } },
            },
          },
          defaults: {
            currency: "eur",
            profile: { product_description: "Prestations sur rendez-vous" },
            // No Stripe space for the pro: fees and losses are Higani's.
            responsibilities: {
              fees_collector: "application",
              losses_collector: "application",
            },
          },
          metadata: { higani_business: businessId },
        },
      }),
    ).id;
    await admin
      .rpc("client_connect_account", {
        p_business_id: businessId,
        p_account: account,
        p_ready: false,
      })
      .throwOnError();
  } else if (accountToken) {
    await stripe(`v2/core/accounts/${account}`, {
      operation: `identity:${accountToken}`,
      body: { account_token: accountToken },
    });
  }
  // Before any payment: Stripe would otherwise pay out by itself, visit or not.
  if (!current?.ready)
    await stripe("v1/balance_settings", {
      operation: `payouts:${account}`,
      body: { "payments[payouts][schedule][interval]": "manual" },
      account,
    });
  if (bankToken)
    await stripe(`v1/accounts/${account}/external_accounts`, {
      operation: `bank:${bankToken}`,
      body: { external_account: bankToken, default_for_currency: "true" },
    });
  return refreshAccount(admin, stripe, businessId, account);
}
