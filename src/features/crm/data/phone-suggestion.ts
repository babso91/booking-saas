import "server-only";

import type { CrmContext } from "@/features/crm/data/directory";
import {
  phoneSuggestionSchema,
  type PhoneSuggestionDto,
  type ResolvePhoneSuggestionInput,
} from "@/features/crm/schemas/phone-suggestion";
import { AppException } from "@/lib/errors";
import { databaseException } from "@/lib/supabase/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";

// The number a customer gave while booking online, when it is not her
// record's (20270101100000_client_phone). She is not verified: only the
// professional adds it.

type Rpc = (
  fn: string,
  args: object,
) => Promise<{
  data: unknown;
  error: Parameters<typeof databaseException>[0] | null;
}>;

export async function getClientPhoneSuggestion(
  client: AppSupabaseClient,
  context: CrmContext,
  clientId: string,
): Promise<PhoneSuggestionDto | null> {
  const { data, error } = await (client.rpc as unknown as Rpc).call(
    client,
    "crm_client_phone_suggestion",
    { p_business_id: context.businessId, p_client_id: clientId },
  );
  if (error) throw databaseException(error);
  const parsed = phoneSuggestionSchema.nullable().safeParse(data);
  if (!parsed.success) {
    throw new AppException("internal", { cause: parsed.error });
  }
  return parsed.data;
}

export async function resolveClientPhoneSuggestion(
  client: AppSupabaseClient,
  context: CrmContext,
  input: ResolvePhoneSuggestionInput,
  accept: boolean,
): Promise<void> {
  const { error } = await (client.rpc as unknown as Rpc).call(
    client,
    "crm_resolve_client_phone",
    {
      p_business_id: context.businessId,
      p_client_id: input.clientId,
      p_source_id: input.sourceId,
      p_expected_version: input.expectedVersion,
      p_accept: accept,
    },
  );
  if (error) throw databaseException(error);
}
