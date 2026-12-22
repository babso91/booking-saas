"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { runBusinessAction } from "@/features/businesses/actions/run-business-action";
import { AppException } from "@/lib/errors";
import { databaseException } from "@/lib/supabase/errors";
import type { Json } from "@/types/database.generated";

import { paymentRuleSchema, type PaymentRule } from "./model";

const readRuleSchema = z.strictObject({
  serviceId: z.uuid(),
});

const saveRuleSchema = z.strictObject({
  serviceId: z.uuid(),
  rule: paymentRuleSchema,
});

export async function getServicePaymentRuleAction(input: unknown) {
  return runBusinessAction(
    readRuleSchema,
    input,
    async ({ client, businessId }, data): Promise<PaymentRule> => {
      const { data: raw, error } = await client.rpc("client_payment_rule", {
        p_business_id: businessId,
        p_service_id: data.serviceId,
      });
      if (error) throw databaseException(error);
      const parsed = paymentRuleSchema.safeParse(raw);
      if (!parsed.success) {
        throw new AppException("internal");
      }
      return parsed.data;
    },
  );
}

export async function saveServicePaymentRuleAction(input: unknown) {
  const res = await runBusinessAction(
    saveRuleSchema,
    input,
    async ({ client, businessId }, data): Promise<PaymentRule> => {
      const { data: raw, error } = await client.rpc("client_payment_rule", {
        p_business_id: businessId,
        p_service_id: data.serviceId,
        p_rule: data.rule as unknown as Json,
      });
      if (error) throw databaseException(error);
      const parsed = paymentRuleSchema.safeParse(raw);
      if (!parsed.success) {
        throw new AppException("internal");
      }
      return parsed.data;
    },
  );
  if (res.ok) {
    revalidatePath("/app/settings/payments");
    revalidatePath("/b/[slug]", "page");
  }
  return res;
}
