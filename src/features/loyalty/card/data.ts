import "server-only";

import {
  loyaltyCardLookSchema,
  type LoyaltyCardLook,
  type SetLoyaltyCardLookInput,
} from "@/features/loyalty/card/schemas";
import { databaseException } from "@/lib/supabase/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";

export type LoyaltyCardDto = { look: LoyaltyCardLook | null; version: number };

/** A look this code cannot read (a later version) is the standard card. */
function toLook(value: unknown): LoyaltyCardLook | null {
  return loyaltyCardLookSchema.safeParse(value).data ?? null;
}

function toDto(data: unknown): LoyaltyCardDto {
  const { look, version } = data as { look: unknown; version: number };
  return { look: toLook(look), version };
}

export async function getLoyaltyCard(
  client: AppSupabaseClient,
  businessId: string,
): Promise<LoyaltyCardDto> {
  const { data, error } = await client.rpc("loyalty_card_look", {
    p_business_id: businessId,
  });
  if (error) throw databaseException(error);
  return toDto(data);
}

export async function setLoyaltyCard(
  client: AppSupabaseClient,
  businessId: string,
  input: SetLoyaltyCardLookInput,
): Promise<LoyaltyCardDto> {
  const { data, error } = await client.rpc("loyalty_set_card_look", {
    p_business_id: businessId,
    p_look: input.look,
    p_expected_version: input.expectedVersion,
  });
  if (error) throw databaseException(error);
  return toDto(data);
}

/** The signed-in customer's card; null: the standard card. */
export async function getHubLoyaltyCard(
  admin: AppSupabaseClient,
  token: string,
  businessId: string,
): Promise<LoyaltyCardLook | null> {
  const { data, error } = await admin.rpc("client_hub_loyalty_card", {
    p_session_token: token,
    p_business_id: businessId,
  });
  if (error) throw databaseException(error);
  return toLook(data);
}
