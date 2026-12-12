import "server-only";

import { z } from "zod";

import { AppException } from "@/lib/errors";
import { databaseException } from "@/lib/supabase/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";

import { reservedReminderSchema, smsUsageSchema } from "./contracts";
import type { SmsOutcome } from "./transport";

export async function smsCandidates(
  client: AppSupabaseClient,
  limit: number,
  businessId?: string,
) {
  const { data, error } = await client.rpc("sms_next_candidates", {
    p_limit: limit,
    p_business_id: businessId,
  });
  if (error) throw databaseException(error);
  return z.array(z.uuid()).parse(data);
}

export async function reserveSmsReminder(
  client: AppSupabaseClient,
  appointmentId: string,
) {
  const { data, error } = await client.rpc("sms_reserve_reminder", {
    p_appointment_id: appointmentId,
  });
  if (error) throw databaseException(error);
  return reservedReminderSchema.nullable().parse(data);
}

export async function finishSmsReminder(
  client: AppSupabaseClient,
  appointmentId: string,
  outcome: SmsOutcome,
) {
  const { data, error } = await client.rpc("sms_finish_reminder", {
    p_appointment_id: appointmentId,
    p_outcome: outcome.status,
    p_provider_message_id:
      outcome.status === "sent"
        ? (outcome.providerMessageId ?? undefined)
        : undefined,
  });
  if (error) throw databaseException(error);
  return data === true;
}

export async function getSmsUsage(
  client: AppSupabaseClient,
  businessId: string,
) {
  const { data, error } = await client.rpc("sms_usage", {
    p_business_id: businessId,
  });
  if (error) throw databaseException(error);
  return smsUsageSchema.parse(data);
}

export async function setSmsSender(
  client: AppSupabaseClient,
  businessId: string,
  sender: string | null,
) {
  const { data, error } = await client.rpc("sms_set_sender", {
    p_business_id: businessId,
    p_sender: sender ?? undefined,
  });
  if (error?.code === "42501") throw new AppException("forbidden");
  if (error) throw databaseException(error);
  return smsUsageSchema.parse(data);
}
