"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { runBusinessAction } from "@/features/businesses/actions/run-business-action";

import { getEmailLook, setEmailLook } from "./data";
import { setEmailLookSchema } from "./schemas";

export async function getEmailLookAction() {
  return runBusinessAction(z.undefined(), undefined, ({ client, businessId }) =>
    getEmailLook(client, businessId),
  );
}

/** `version_conflict` on a stale `expectedVersion`. */
export async function setEmailLookAction(input: unknown) {
  const result = await runBusinessAction(
    setEmailLookSchema,
    input,
    ({ client, businessId }, data) => setEmailLook(client, businessId, data),
  );
  if (result.ok) revalidatePath("/app", "layout");
  return result;
}
