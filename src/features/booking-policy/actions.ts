"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { runBusinessAction } from "@/features/businesses/actions/run-business-action";
import { bookingPolicySchema } from "@/features/booking-policy/schemas";
import { databaseException } from "@/lib/supabase/errors";
import { AppException } from "@/lib/errors";

// Sets the Client Hub policy (owner or admin). Appointments already made keep
// the policy they were made under (docs/CLIENT_HUB_CONTRACT.md).
export async function setBookingPolicyAction(input: unknown) {
  const result = await runBusinessAction(
    bookingPolicySchema.extend({ businessId: z.uuid() }),
    input,
    async ({ client, businessId, role }, data) => {
      // A form left open while another business was chosen changes neither.
      if (businessId !== data.businessId || role === "practitioner") {
        throw new AppException("forbidden");
      }
      const { data: saved, error } = await (
        client.rpc as unknown as (
          fn: string,
          args: object,
        ) => Promise<{
          data: unknown;
          error: Parameters<typeof databaseException>[0] | null;
        }>
      )("set_booking_policy", {
        p_business_id: businessId,
        p_cancellation_lead_minutes: data.cancellationLeadMinutes,
        p_reschedule_lead_minutes: data.rescheduleLeadMinutes,
      });
      if (error) throw databaseException(error);
      return bookingPolicySchema.parse(saved);
    },
  );
  if (result.ok) revalidatePath("/app", "layout");
  return result;
}

// Opens or closes her waiting list. Closing stops every open offer.
export async function setWaitlistEnabledAction(input: unknown) {
  const result = await runBusinessAction(
    z.object({ enabled: z.boolean() }),
    input,
    async ({ client, businessId }, data) => {
      const { data: saved, error } = await (
        client.rpc as unknown as (
          fn: string,
          args: object,
        ) => Promise<{
          data: unknown;
          error: Parameters<typeof databaseException>[0] | null;
        }>
      )("set_waitlist_enabled", {
        p_business_id: businessId,
        p_enabled: data.enabled,
      });
      if (error) throw databaseException(error);
      return { enabled: saved === true };
    },
  );
  if (result.ok) revalidatePath("/app", "layout");
  return result;
}

/** Whether her clients must give a phone number online (owner or admin). */
export async function setRequireClientPhoneAction(input: unknown) {
  const result = await runBusinessAction(
    z.object({ required: z.boolean() }),
    input,
    async ({ client, businessId, role }, data) => {
      if (role === "practitioner") throw new AppException("forbidden");
      const { data: saved, error } = await client
        .from("business_settings")
        .update({ require_client_phone: data.required })
        .eq("business_id", businessId)
        .select("require_client_phone")
        .maybeSingle();
      if (error) throw databaseException(error);
      if (!saved) throw new AppException("forbidden");
      return { required: saved.require_client_phone };
    },
  );
  if (result.ok) revalidatePath("/app", "layout");
  return result;
}
