"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { runBusinessAction } from "@/features/businesses/actions/run-business-action";
import { databaseException } from "@/lib/supabase/errors";

import {
  packageIssueInputSchema,
  packageSummarySchema,
  processingPhasesSchema,
} from "./model";

type UntypedRpc = {
  rpc: (
    fn: string,
    args?: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: unknown }>;
};

export async function issuePackageUiAction(input: unknown) {
  const res = await runBusinessAction(
    packageIssueInputSchema,
    input,
    async ({ client, businessId }, data) => {
      const db = client as unknown as UntypedRpc;
      const { data: id, error } = await db.rpc("package_issue", {
        p_business_id: businessId,
        p_client_id: data.clientId,
        p_service_id: data.serviceId,
        p_sessions: data.sessions,
        p_request_id: data.requestId,
        p_title: data.title,
      });
      if (error) throw databaseException(error as never);
      return {
        id: z.uuid().parse(id),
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
    async ({ client, businessId }, data) => {
      const db = client as unknown as UntypedRpc;
      const { data: rows, error } = await db.rpc("package_list", {
        p_business_id: businessId,
        p_client_id: data.clientId,
      });
      if (error) throw databaseException(error as never);
      return packageSummarySchema.array().parse(rows ?? []);
    },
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
    async ({ client, businessId }, data) => {
      const db = client as unknown as UntypedRpc;
      const { data: saved, error } = await db.rpc("service_processing", {
        p_business_id: businessId,
        p_service_id: data.serviceId,
        p_phases: data.phases,
      });
      if (error) throw databaseException(error as never);
      return saved;
    },
  );
  if (res.ok) revalidatePath("/app/packages");
  return res;
}
