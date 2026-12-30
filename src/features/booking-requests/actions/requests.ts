"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { runBusinessAction } from "@/features/businesses/actions/run-business-action";
import { kickCalendarOutbound } from "@/features/calendar/data/outbound-kick";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { AppSupabaseClient } from "@/lib/supabase/types";

import { kickEmailOutbox } from "@/features/notifications/data/kick";

import { kickRequestEmails } from "../data/emails";
import {
  approveBookingRequest,
  declineBookingRequest,
  listBusinessBookingRequests,
} from "../data/requests";
import {
  approveBookingRequestSchema,
  declineBookingRequestSchema,
} from "../schemas/request";

function revalidateRequestsPages() {
  revalidatePath("/app/requests");
  revalidatePath("/app");
}

export async function listBookingRequestsAction() {
  return runBusinessAction(z.undefined(), undefined, ({ client, businessId }) =>
    listBusinessBookingRequests(
      client,
      createAdminSupabaseClient() as AppSupabaseClient,
      businessId,
    ),
  );
}

export async function approveBookingRequestAction(input: unknown) {
  const result = await runBusinessAction(
    approveBookingRequestSchema,
    input,
    ({ client, businessId }, data) =>
      approveBookingRequest(client, businessId, data),
  );
  if (result.ok) {
    kickCalendarOutbound({ appointmentId: result.data.appointmentId });
    kickEmailOutbox({ appointmentId: result.data.appointmentId });
    revalidateRequestsPages();
  }
  return result;
}

export async function declineBookingRequestAction(input: unknown) {
  const result = await runBusinessAction(
    declineBookingRequestSchema,
    input,
    ({ client, businessId }, data) =>
      declineBookingRequest(client, businessId, data),
  );
  if (result.ok) {
    kickRequestEmails(
      createAdminSupabaseClient() as AppSupabaseClient,
      result.data.bookingRequestId,
    );
    revalidateRequestsPages();
  }
  return result;
}
