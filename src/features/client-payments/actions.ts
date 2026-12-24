"use server";

import { z } from "zod";

import { runBusinessAction } from "@/features/businesses/actions/run-business-action";
import { databaseException } from "@/lib/supabase/errors";

import { onlineMoneySchema, paymentRuleSchema } from "./contracts";

const saveRuleSchema = z.strictObject({
  serviceId: z.uuid(),
  rule: paymentRuleSchema,
});

const saveRuleForAllSchema = z.strictObject({ rule: paymentRuleSchema });
const appliedSchema = z.object({
  applied: z.int(),
  /** Services whose price cannot carry it: unchanged. */
  skipped: z.array(z.uuid()),
});

/** The same rule on every active service, all or nothing. */
export async function savePaymentRuleForAllAction(input: unknown) {
  return runBusinessAction(
    saveRuleForAllSchema,
    input,
    async ({ client, businessId }, { rule }) => {
      const { data, error } = await client.rpc("client_payment_rule_all", {
        p_business_id: businessId,
        p_rule: rule,
      });
      if (error) throw databaseException(error);
      return appliedSchema.parse(data);
    },
  );
}

/**
 * With a visit: what was paid online for it, to ask who cancels. Without:
 * the refunds on their way or stuck (owner only).
 */
export async function getOnlineMoneyAction(input: unknown) {
  return runBusinessAction(
    z.strictObject({ appointmentId: z.uuid().optional() }),
    input,
    async ({ client, businessId }, { appointmentId }) => {
      const { data, error } = await client.rpc("client_online_money", {
        p_business_id: businessId,
        p_appointment_id: appointmentId,
      });
      if (error) throw databaseException(error);
      return onlineMoneySchema.parse(data);
    },
  );
}

/** Owner only, and only once her Stripe account is ready: PostgreSQL decides. */
export async function savePaymentRuleAction(input: unknown) {
  return runBusinessAction(
    saveRuleSchema,
    input,
    async ({ client, businessId }, { serviceId, rule }) => {
      const { data, error } = await client.rpc("client_payment_rule", {
        p_business_id: businessId,
        p_service_id: serviceId,
        p_rule: rule,
      });
      if (error) throw databaseException(error);
      return paymentRuleSchema.parse(data);
    },
  );
}
