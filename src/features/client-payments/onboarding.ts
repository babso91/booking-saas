import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { AppSupabaseClient } from "@/lib/supabase/types";
import { AppException } from "@/lib/errors";
import type { ConnectAnswer, ConnectInput } from "./contracts";
import { euros, platform, type Platform } from "./stripe-api";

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
    opened: true,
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

/** What the pro already told Higani, so that Stripe does not ask again. */
export type ProPage = { name: string; url: string };

/**
 * The name the pro's customers read on their bank statement: 5 to 22 plain
 * characters with a letter. Undefined: the pro chooses it in Stripe's form.
 */
export function statementName(name: string) {
  const plain = name
    .replace(/œ/gi, "oe")
    .replace(/æ/gi, "ae")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[’']/g, " ")
    .replace(/[^A-Za-z0-9 .&-]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 22)
    .trim()
    .toUpperCase();
  return plain.length >= 5 && /[A-Z]/.test(plain) ? plain : undefined;
}

/**
 * Opens the account, or looks at it again. Stripe bills the pro directly and
 * bears the losses, so identity and IBAN are given in Stripe's own form,
 * shown inside Higani: nothing of them comes here.
 */
export async function connectAccount(
  admin: AppSupabaseClient,
  businessId: string,
  page: ProPage,
  { accountToken, form }: ConnectInput,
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
    if (!accountToken) return { opened: false, ready: false, needs: [] };
    const descriptor = statementName(page.name);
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
              ...(descriptor ? { statement_descriptor: { descriptor } } : {}),
            },
          },
          defaults: {
            currency: "eur",
            profile: {
              product_description: "Prestations sur rendez-vous",
              // Stripe takes public addresses only, not a local one.
              ...(page.url.startsWith("https://")
                ? { business_url: page.url }
                : {}),
            },
            // Chosen once and for all when the account is created.
            responsibilities: {
              fees_collector: "stripe",
              losses_collector: "stripe",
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
  }
  // Before any payment: Stripe would otherwise pay out by itself, visit or not.
  if (!current?.ready)
    await stripe("v1/balance_settings", {
      operation: `payouts:${account}`,
      body: { "payments[payouts][schedule][interval]": "manual" },
      account,
    });
  // Checks that the account is this business's, before any form is opened.
  const answer = await refreshAccount(admin, stripe, businessId, account);
  if (!form) return answer;
  // A refund or a contested payment larger than the balance: said, not blocking.
  const owing =
    answer.ready &&
    stripe("v1/balance", { account })
      .then((found) => euros(found) < 0)
      .catch(() => false);
  const { client_secret: clientSecret } = z
    .object({ client_secret: z.string().min(1) })
    .parse(
      await stripe("v1/account_sessions", {
        operation: `form:${randomUUID()}`,
        body: {
          account,
          "components[account_onboarding][enabled]": "true",
          // Later on: a new IBAN or address, behind Stripe's own sign-in.
          "components[account_management][enabled]": "true",
          "components[notification_banner][enabled]": "true",
          // To look at a payment. Refunds stay in Higani, which counts them;
          // a contested payment can only be answered here.
          "components[payments][enabled]": "true",
          "components[payments][features][refund_management]": "false",
          "components[payments][features][capture_payments]": "false",
          "components[payments][features][dispute_management]": "true",
          "components[payments][features][smart_disputes_management]": "false",
        },
      }),
    );
  return { ...answer, clientSecret, owing: await owing };
}
