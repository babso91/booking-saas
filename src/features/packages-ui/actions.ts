"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { serviceProcessing } from "@/features/availability/processing";
import { runBusinessAction } from "@/features/businesses/actions/run-business-action";
import { issuePackage, listPackages } from "@/features/packages";
import { databaseException } from "@/lib/supabase/errors";

import { packageIssueInputSchema, processingPhasesSchema } from "./model";

export async function issuePackageUiAction(input: unknown) {
  const res = await runBusinessAction(
    packageIssueInputSchema,
    input,
    async ({ client, businessId }, data) => {
      const id = await issuePackage(client, businessId, data);
      return {
        id,
        serviceId: data.serviceId,
        sessions: data.sessions,
        title: data.title,
        remaining: data.sessions,
      };
    },
  );
  if (res.ok) revalidatePath("/app/packages");
  return res;
}

export async function listClientPackagesUiAction(input: unknown) {
  return runBusinessAction(
    z.strictObject({ clientId: z.uuid() }),
    input,
    ({ client, businessId }, data) =>
      listPackages(client, businessId, data.clientId),
  );
}

export async function readServiceProcessingUiAction(input: unknown) {
  return runBusinessAction(
    z.strictObject({ serviceId: z.uuid() }),
    input,
    ({ client, businessId }, data) =>
      serviceProcessing(client, businessId, data.serviceId),
  );
}

const saveProcessingSchema = z.strictObject({
  serviceId: z.uuid(),
  phases: z.union([
    processingPhasesSchema,
    z.strictObject({ enabled: z.literal(false) }),
  ]),
});

export async function saveServiceProcessingUiAction(input: unknown) {
  const res = await runBusinessAction(
    saveProcessingSchema,
    input,
    ({ client, businessId }, data) =>
      serviceProcessing(client, businessId, data.serviceId, data.phases),
  );
  if (res.ok) revalidatePath("/app/packages");
  return res;
}

const searchClientsSchema = z.strictObject({
  query: z.string().trim().max(80),
});

export async function searchClientsUiAction(input: unknown) {
  return runBusinessAction(
    searchClientsSchema,
    input,
    async ({ client, businessId }, data) => {
      const sanitized = data.query.replace(/[,%()\\]/g, " ").trim();
      let query = client
        .from("clients")
        .select("id, first_name, last_name")
        .eq("business_id", businessId)
        .is("erased_at", null)
        .order("first_name", { ascending: true })
        .limit(50);

      if (sanitized.length > 0) {
        query = query.or(
          `first_name.ilike.%${sanitized}%,last_name.ilike.%${sanitized}%,email.ilike.%${sanitized}%`,
        );
      }

      const { data: rows, error } = await query;
      if (error) throw databaseException(error);

      return (rows ?? []).map((c) => ({
        id: c.id,
        displayName: [c.first_name, c.last_name].filter(Boolean).join(" "),
      }));
    },
  );
}
