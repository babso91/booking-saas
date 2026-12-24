"use server";

import { runBusinessAction } from "@/features/businesses/actions/run-business-action";
import { AppException } from "@/lib/errors";
import { databaseException } from "@/lib/supabase/errors";

import { readMoneyBook } from "./data";
import {
  chargeFeeSchema,
  correctMoneySchema,
  endExpenseSchema,
  readMoneySchema,
  receiveMoneySchema,
  spendMoneySchema,
} from "./model";

// PostgreSQL decides everything: owner only, append-only, idempotent.

export async function getMoneyBookAction(input: unknown) {
  return runBusinessAction(
    readMoneySchema,
    input,
    ({ client, businessId }, { month }) =>
      readMoneyBook(client, businessId, month),
  );
}

export async function receiveMoneyAction(input: unknown) {
  return runBusinessAction(
    receiveMoneySchema,
    input,
    async ({ client, businessId }, data) => {
      const { data: id, error } = await client.rpc("money_receive", {
        p_business_id: businessId,
        p_request_id: data.requestId,
        p_kind: data.kind,
        p_amount: data.amount,
        p_method: data.method,
        p_day: "day" in data ? data.day : undefined,
        ...("visitId" in data
          ? { p_appointment_id: data.visitId, p_due: data.due }
          : { p_label: data.label }),
      });
      if (error) throw databaseException(error);
      return id;
    },
  );
}

export async function correctMoneyAction(input: unknown) {
  return runBusinessAction(
    correctMoneySchema,
    input,
    async ({ client, businessId }, { id }) => {
      const { data, error } = await client.rpc("money_correct", {
        p_business_id: businessId,
        p_id: id,
      });
      if (error) throw databaseException(error);
      return data;
    },
  );
}

/** Her client agreed to this fee when booking; the server checks it is due. */
export async function chargeFeeAction(input: unknown) {
  return runBusinessAction(
    chargeFeeSchema,
    input,
    async ({ client, businessId }, { visitId }) => {
      const { data, error } = await client.rpc("client_request_fee", {
        p_business_id: businessId,
        p_appointment_id: visitId,
      });
      if (error) throw databaseException(error);
      if (!data) throw new AppException("stale_payment");
      return data;
    },
  );
}

export async function spendMoneyAction(input: unknown) {
  return runBusinessAction(
    spendMoneySchema,
    input,
    async ({ client, businessId }, data) => {
      const { data: id, error } = await client.rpc("money_spend", {
        p_business_id: businessId,
        p_request_id: data.requestId,
        p_label: data.label,
        p_amount: data.amount,
        p_day: data.day,
        p_monthly: data.monthly,
      });
      if (error) throw databaseException(error);
      return id;
    },
  );
}

export async function endExpenseAction(input: unknown) {
  return runBusinessAction(
    endExpenseSchema,
    input,
    async ({ client, businessId }, { id, remove }) => {
      const { data, error } = await client.rpc("money_spend_end", {
        p_business_id: businessId,
        p_id: id,
        p_remove: remove,
      });
      if (error) throw databaseException(error);
      return data;
    },
  );
}
