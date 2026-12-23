"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { runBusinessAction } from "@/features/businesses/actions/run-business-action";
import { AppException } from "@/lib/errors";
import { databaseException } from "@/lib/supabase/errors";

const reminderSettingsSchema = z.object({
  emailRemindersEnabled: z.boolean(),
  smsRemindersEnabled: z.boolean(),
});

/** Switches one reminder channel; the other one is left as it is. */
export async function setReminderChannelAction(input: unknown) {
  const result = await runBusinessAction(
    z.object({
      businessId: z.uuid(),
      channel: z.enum(["email", "sms"]),
      enabled: z.boolean(),
    }),
    input,
    async ({ client, businessId, role }, data) => {
      if (businessId !== data.businessId || role === "practitioner") {
        throw new AppException("forbidden");
      }
      const { data: saved, error } = await client.rpc("set_reminder_settings", {
        p_business_id: businessId,
        ...(data.channel === "email"
          ? { p_email: data.enabled }
          : { p_sms: data.enabled }),
      });
      if (error) throw databaseException(error);
      return reminderSettingsSchema.parse(saved);
    },
  );
  if (result.ok) revalidatePath("/app/settings/hours");
  return result;
}
