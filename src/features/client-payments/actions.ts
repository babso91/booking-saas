"use server";

import { z } from "zod";

import { runBusinessAction } from "@/features/businesses/actions/run-business-action";
import { databaseException } from "@/lib/supabase/errors";

import { paymentRuleSchema } from "./contracts";

const saveRuleSchema = z.strictObject({
  serviceId: z.uuid(),
  rule: paymentRuleSchema,
});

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
