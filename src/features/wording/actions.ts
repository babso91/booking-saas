"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { runBusinessAction } from "@/features/businesses/actions/run-business-action";
import { AppException } from "@/lib/errors";

import { readWording, setAddressForm, setClientTerm } from "./data";
import { addressFormSchema, clientTermSchema } from "./model";

/** `{ clientTerm, addressForm }` : ses choix, ou les défauts. */
export async function getWordingAction() {
  return runBusinessAction(
    z.undefined(),
    undefined,
    ({ client, userId, businessId }) =>
      readWording(client, { userId, businessId }),
  );
}

/** « client », « cliente » ou son propre mot ; propriétaire ou admin (`forbidden` sinon). */
export async function setClientTermAction(input: unknown) {
  const result = await runBusinessAction(
    z.object({ clientTerm: clientTermSchema }),
    input,
    async ({ client, businessId, role }, data) => {
      if (role === "practitioner") throw new AppException("forbidden");
      return setClientTerm(client, businessId, data.clientTerm);
    },
  );
  if (result.ok) revalidatePath("/app", "layout");
  return result;
}

/** "feminine", "masculine", "neutral" ou null (sans accord) ; son profil. */
export async function setAddressFormAction(input: unknown) {
  const result = await runBusinessAction(
    z.object({ addressForm: addressFormSchema }),
    input,
    ({ client, userId }, data) =>
      setAddressForm(client, userId, data.addressForm),
  );
  if (result.ok) revalidatePath("/app", "layout");
  return result;
}
