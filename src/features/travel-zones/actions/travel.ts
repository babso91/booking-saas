"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { runBusinessAction } from "@/features/businesses/actions/run-business-action";

import {
  getAppointmentTravelDetails,
  getBusinessTravelSettings,
  markAppointmentEnRoute,
  replaceBusinessTravelSettings,
} from "../data/travel";
import {
  markEnRouteSchema,
  replaceTravelSettingsSchema,
} from "../schemas/travel";

function revalidateTravelPages() {
  revalidatePath("/app/settings/travel");
  revalidatePath("/app");
  revalidatePath("/b/[slug]", "page");
}

export async function getTravelSettingsAction() {
  return runBusinessAction(z.undefined(), undefined, ({ client, businessId }) =>
    getBusinessTravelSettings(client, businessId),
  );
}

export async function saveTravelSettingsAction(input: unknown) {
  const result = await runBusinessAction(
    replaceTravelSettingsSchema,
    input,
    ({ client, businessId }, data) =>
      replaceBusinessTravelSettings(client, businessId, data),
  );
  if (result.ok) revalidateTravelPages();
  return result;
}

export async function getAppointmentTravelDetailsAction(input: unknown) {
  return runBusinessAction(
    markEnRouteSchema,
    input,
    ({ client, businessId }, data) =>
      getAppointmentTravelDetails(client, businessId, data.appointmentId),
  );
}

export async function markAppointmentEnRouteAction(input: unknown) {
  const result = await runBusinessAction(
    markEnRouteSchema,
    input,
    ({ client, businessId }, data) =>
      markAppointmentEnRoute(client, businessId, data.appointmentId),
  );
  if (result.ok) revalidatePath("/app");
  return result;
}
