import "server-only";

import { z } from "zod";

import { DEFAULT_CANCEL_LEAD } from "@/features/public-booking/client/payment-terms";
import { connectPublishableKey } from "@/lib/env/public";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { databaseException } from "@/lib/supabase/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";

import { onlineMoneySchema, paymentRuleSchema } from "./contracts";
import type { ConnectStatus, PaymentSettings } from "./settings";
import { connectAvailable } from "./stripe";

/** Read for the owner only: the page checks her role first. */
export async function readPaymentSettings(
  client: AppSupabaseClient,
  businessId: string,
): Promise<PaymentSettings> {
  const [services, settings, status] = await Promise.all([
    client
      .from("services")
      .select("id, name, price_cents")
      .eq("business_id", businessId)
      .eq("active", true)
      .order("display_order"),
    client
      .from("business_settings")
      .select("currency, cancellation_lead_minutes")
      .eq("business_id", businessId)
      .maybeSingle(),
    readStatus(businessId),
  ]);
  if (services.error) throw databaseException(services.error);
  return {
    status,
    currency: settings.data?.currency ?? "EUR",
    cancelLeadMinutes:
      settings.data?.cancellation_lead_minutes ?? DEFAULT_CANCEL_LEAD,
    // shortcut: one short read per service, group them in one function when a
    // catalogue grows past a few dozen.
    services: await Promise.all(
      services.data.map(async ({ id, name, price_cents }) => {
        const { data, error } = await client.rpc("client_payment_rule", {
          p_business_id: businessId,
          p_service_id: id,
        });
        const rule = paymentRuleSchema.safeParse(data);
        return {
          id,
          name,
          priceCents: price_cents,
          rule: !error && rule.success ? rule.data : null,
        };
      }),
    ),
  };
}

/** With a visit: what was paid online for it. Without: refunds to follow. */
export async function readOnlineMoney(
  client: AppSupabaseClient,
  businessId: string,
  appointmentId?: string,
) {
  const { data, error } = await client.rpc("client_online_money", {
    p_business_id: businessId,
    p_appointment_id: appointmentId,
  });
  if (error) throw databaseException(error);
  return onlineMoneySchema.parse(data);
}

async function readStatus(businessId: string): Promise<ConnectStatus> {
  try {
    const { data } = await createAdminSupabaseClient()
      .rpc("client_connect_account", { p_business_id: businessId })
      .throwOnError();
    if (data && z.object({ ready: z.boolean() }).parse(data).ready)
      return "ready";
    if (!connectAvailable() || !connectPublishableKey()) return "soon";
    return data ? "started" : "none";
  } catch {
    return null;
  }
}
