"use server";

import { revalidatePath } from "next/cache";

import { runBusinessAction } from "@/features/businesses/actions/run-business-action";
import { getClientRecord } from "@/features/crm/data/client-management";
import {
  getClientPhoneSuggestion,
  resolveClientPhoneSuggestion,
} from "@/features/crm/data/phone-suggestion";
import { clientIdSchema } from "@/features/crm/schemas/crm";
import { resolvePhoneSuggestionSchema } from "@/features/crm/schemas/phone-suggestion";

/** The number she gave while booking online, or null. */
export async function getClientPhoneSuggestionAction(input: unknown) {
  return runBusinessAction(
    clientIdSchema,
    input,
    ({ client, businessId }, { clientId }) =>
      getClientPhoneSuggestion(client, { businessId }, clientId),
  );
}

/** « Ajouter à sa fiche » ; answers her updated record. */
export async function acceptClientPhoneSuggestionAction(input: unknown) {
  const result = await runBusinessAction(
    resolvePhoneSuggestionSchema,
    input,
    async ({ client, businessId }, data) => {
      await resolveClientPhoneSuggestion(client, { businessId }, data, true);
      return getClientRecord(client, { businessId }, data.clientId);
    },
  );
  if (result.ok) revalidatePath("/app", "layout");
  return result;
}

/** « Ignorer » ; this number is never proposed again. */
export async function dismissClientPhoneSuggestionAction(input: unknown) {
  const result = await runBusinessAction(
    resolvePhoneSuggestionSchema,
    input,
    async ({ client, businessId }, data) => {
      await resolveClientPhoneSuggestion(client, { businessId }, data, false);
      return { dismissed: true as const };
    },
  );
  if (result.ok) revalidatePath("/app", "layout");
  return result;
}
