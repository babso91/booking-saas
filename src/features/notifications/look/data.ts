import "server-only";

import { databaseException } from "@/lib/supabase/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";

import {
  emailLookSchema,
  type EmailImageKind,
  type EmailLook,
  type SetEmailLookInput,
} from "./schemas";

export type EmailLookDto = { look: EmailLook | null; version: number };

/** Her look with the full address of each image. */
export type EmailLookToSend = Omit<EmailLook, "images"> & {
  images: Record<EmailImageKind, string | null>;
};

/** A look this code cannot read (a later version) is the default model. */
function toLook(value: unknown): EmailLook | null {
  return emailLookSchema.safeParse(value).data ?? null;
}

function toDto(data: unknown): EmailLookDto {
  const { look, version } = data as { look: unknown; version: number };
  return { look: toLook(look), version };
}

export const emailImagePath = (id: string) => `/api/email-images/${id}`;

export async function getEmailLook(
  client: AppSupabaseClient,
  businessId: string,
): Promise<EmailLookDto> {
  const { data, error } = await client.rpc("email_look", {
    p_business_id: businessId,
  });
  if (error) throw databaseException(error);
  return toDto(data);
}

export async function setEmailLook(
  client: AppSupabaseClient,
  businessId: string,
  input: SetEmailLookInput,
): Promise<EmailLookDto> {
  const { data, error } = await client.rpc("email_set_look", {
    p_business_id: businessId,
    p_look: input.look,
    p_expected_version: input.expectedVersion,
  });
  if (error) throw databaseException(error);
  return toDto(data);
}

/** For a sender: her look, or null for the default model. */
export async function readEmailLook(
  admin: AppSupabaseClient,
  of: { businessId: string } | { offerId: string },
  appUrl: string,
): Promise<EmailLookToSend | null> {
  const { data, error } = await admin.rpc(
    "email_look_to_send",
    "businessId" in of
      ? { p_business_id: of.businessId }
      : { p_offer_id: of.offerId },
  );
  if (error) throw databaseException(error);
  const look = toLook(data);
  if (!look) return null;
  const images = Object.fromEntries(
    Object.entries(look.images).map(([kind, id]) => [
      kind,
      id && new URL(emailImagePath(id), appUrl).toString(),
    ]),
  ) as EmailLookToSend["images"];
  return { ...look, images };
}
