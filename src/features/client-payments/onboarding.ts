import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { AppSupabaseClient } from "@/lib/supabase/types";
import { AppException } from "@/lib/errors";

/** Calls Stripe for the platform; anything unexpected is one same refusal. */
function platform(key: string, origin: string, http: typeof fetch) {
  if (
    !/^sk_(live|test)_/.test(key) ||
    (key.startsWith("sk_live_") && !origin.startsWith("https://"))
  )
    throw new AppException("booking_unavailable");
  return async (
    path: string,
    operation?: string,
    params?: Record<string, string>,
  ) => {
    const res = await http("https://api.stripe.com/v1/" + path, {
      method: operation ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + key,
        ...(operation
          ? {
              "Idempotency-Key": "higani:connect:" + operation,
              "Content-Type": "application/x-www-form-urlencoded",
            }
          : {}),
      },
      body: params ? new URLSearchParams(params) : undefined,
      signal: AbortSignal.timeout(8000),
      redirect: "error",
    });
    if (!res.ok) throw new AppException("booking_unavailable");
    return res.json();
  };
}
/** One-time links of the professional, on Stripe's own domain only. */
const linkSchema = z.object({
  url: z.url({ protocol: /^https$/, hostname: /^connect\.stripe\.com$/ }),
});

export async function connectAccount(
  admin: AppSupabaseClient,
  businessId: string,
  key: string,
  origin: string,
  http: typeof fetch = fetch,
) {
  const stripe = platform(key, origin, http);
  const current = await admin
    .rpc("client_connect_account", { p_business_id: businessId })
    .throwOnError();
  const id = z.string().regex(/^acct_[A-Za-z0-9]+$/);
  const account = current.data
    ? z.object({ account: id }).parse(current.data).account
    : z.object({ id }).parse(
        await stripe("accounts", "account:" + businessId, {
          type: "express",
          "capabilities[card_payments][requested]": "true",
          "capabilities[transfers][requested]": "true",
          "metadata[higani_business]": businessId,
        }),
      ).id;
  const details = z
    .object({
      id,
      charges_enabled: z.boolean(),
      payouts_enabled: z.boolean(),
      metadata: z.object({ higani_business: z.literal(businessId) }),
    })
    .parse(await stripe("accounts/" + account));
  if (details.id !== account) throw new AppException("forbidden");
  const ready = details.charges_enabled && details.payouts_enabled;
  await admin
    .rpc("client_connect_account", {
      p_business_id: businessId,
      p_account: account,
      p_ready: ready,
    })
    .throwOnError();
  if (ready) return { ready };
  const link = await stripe("account_links", "link:" + randomUUID(), {
    account,
    type: "account_onboarding",
    return_url: origin + "/app/settings/payments?connect=return",
    refresh_url: origin + "/app/settings/payments?connect=refresh",
  });
  return { ready, url: linkSchema.parse(link).url };
}

/**
 * Opens her own Stripe space: a link that works once, asked when she taps,
 * never kept nor logged.
 */
export async function dashboardLink(
  admin: AppSupabaseClient,
  businessId: string,
  key: string,
  origin: string,
  http: typeof fetch = fetch,
) {
  const stripe = platform(key, origin, http);
  const { data } = await admin
    .rpc("client_connect_account", { p_business_id: businessId })
    .throwOnError();
  if (!data) throw new AppException("not_found");
  const { account } = z
    .object({ account: z.string().regex(/^acct_[A-Za-z0-9]+$/) })
    .parse(data);
  return linkSchema.parse(
    await stripe(
      `accounts/${account}/login_links`,
      "login:" + randomUUID(),
      {},
    ),
  );
}
