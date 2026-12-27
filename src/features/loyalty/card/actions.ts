"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { runBusinessAction } from "@/features/businesses/actions/run-business-action";
import { getLoyaltyCard, setLoyaltyCard } from "@/features/loyalty/card/data";
import { setLoyaltyCardLookSchema } from "@/features/loyalty/card/schemas";

export async function getLoyaltyCardAction() {
  return runBusinessAction(z.undefined(), undefined, ({ client, businessId }) =>
    getLoyaltyCard(client, businessId),
  );
}

/** `version_conflict` on a stale `expectedVersion`. */
export async function setLoyaltyCardAction(input: unknown) {
  const result = await runBusinessAction(
    setLoyaltyCardLookSchema,
    input,
    ({ client, businessId }, data) => setLoyaltyCard(client, businessId, data),
  );
  if (result.ok) revalidatePath("/app", "layout");
  return result;
}
