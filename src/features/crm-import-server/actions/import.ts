"use server";

import { revalidatePath } from "next/cache";

import { runBusinessAction } from "@/features/businesses/actions/run-business-action";

import { commitCrmImport, previewCrmImport } from "../data/import";
import {
  commitCrmImportSchema,
  previewCrmImportSchema,
} from "../schemas/import";

export async function previewCrmImportAction(input: unknown) {
  return runBusinessAction(
    previewCrmImportSchema,
    input,
    ({ client, businessId }, data) =>
      previewCrmImport(client, businessId, data),
  );
}

export async function commitCrmImportAction(input: unknown) {
  const result = await runBusinessAction(
    commitCrmImportSchema,
    input,
    ({ client, businessId }, data) => commitCrmImport(client, businessId, data),
  );
  if (result.ok) {
    revalidatePath("/app/clients");
    revalidatePath("/app/clients/import");
  }
  return result;
}
