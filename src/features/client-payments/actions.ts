"use server";

import { z } from "zod";

import { runBusinessAction } from "@/features/businesses/actions/run-business-action";
import { databaseException } from "@/lib/supabase/errors";

import { paymentRuleSchema } from "./contracts";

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
