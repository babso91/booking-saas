"use server";

import { z } from "zod";

import { runBusinessAction } from "@/features/businesses/actions/run-business-action";
import { AppException } from "@/lib/errors";
import { databaseException } from "@/lib/supabase/errors";

import { paymentRuleSchema, refundGivenSchema } from "./contracts";
import { readOnlineMoney } from "./data";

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
    ({ client, businessId }, { appointmentId }) =>
      readOnlineMoney(client, businessId, appointmentId),
  );
}

/** Owner only. Refused once Stripe sent it after all: read again. */
export async function markRefundGivenAction(input: unknown) {
  return runBusinessAction(
    refundGivenSchema,
    input,
    async ({ client, businessId }, { id, method }) => {
      const { data, error } = await client.rpc("client_refund_given", {
        p_business_id: businessId,
        p_id: id,
        p_method: method,
      });
      if (error) throw databaseException(error);
      if (!data) throw new AppException("stale_payment");
      return data;
    },
  );
}

/**
 * A refund in `review` asked again: back to `refunding`, sent within minutes.
 * Owner only. `stale_payment`: it went through meanwhile, read again.
 */
export async function retryRefundAction(input: unknown) {
  return runBusinessAction(
    refundGivenSchema.pick({ id: true }),
    input,
    async ({ client, businessId }, { id }) => {
      const { data, error } = await client.rpc("client_refund_retry", {
        p_business_id: businessId,
        p_id: id,
      });
      if (error) throw databaseException(error);
      if (!data) throw new AppException("stale_payment");
      return data;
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
