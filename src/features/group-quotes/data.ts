import "server-only";

import { createHash, randomBytes } from "node:crypto";

import type { GroupQuoteDraft, GroupQuoteDto } from "./model";
import { opaqueQuoteTokenSchema } from "./schemas";
import { AppException, type AppErrorCode } from "@/lib/errors";
import { databaseException } from "@/lib/supabase/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";
import type { Json } from "@/types/database.generated";

type Rpc = {
  data: unknown;
  error: Parameters<typeof databaseException>[0] | null;
};
type RpcCaller = (fn: string, args: object) => Promise<Rpc>;

async function call<T>(
  client: AppSupabaseClient,
  fn: string,
  args: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await (client.rpc as unknown as RpcCaller)(fn, args);
  if (error) {
    throw databaseException(error);
  }
  return data as T;
}

/** Generates a 32-byte CSPRNG opaque token (64 lowercase hex chars). */
export function generateOpaqueQuoteToken(): string {
  return randomBytes(32).toString("hex");
}

/** SHA-256 hex digest stored in `private.group_quotes.token_hash`. */
export function hashQuoteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createGroupQuote(
  client: AppSupabaseClient,
  businessId: string,
  input: { requestId: string; draft: GroupQuoteDraft },
): Promise<{ quote: GroupQuoteDto; token: string; path: string }> {
  const token = generateOpaqueQuoteToken();
  const tokenHash = hashQuoteToken(token);
  const quote = await call<GroupQuoteDto>(client, "create_group_quote", {
    p_business_id: businessId,
    p_request_id: input.requestId,
    p_token_hash: tokenHash,
    p_draft: input.draft as unknown as Json,
  });
  return {
    quote,
    token,
    path: `/devis/${token}`,
  };
}

export async function listGroupQuotes(
  client: AppSupabaseClient,
  businessId: string,
): Promise<GroupQuoteDto[]> {
  return call<GroupQuoteDto[]>(client, "list_group_quotes", {
    p_business_id: businessId,
  });
}

export async function revokeGroupQuote(
  client: AppSupabaseClient,
  businessId: string,
  quoteId: string,
): Promise<GroupQuoteDto> {
  return call<GroupQuoteDto>(client, "revoke_group_quote", {
    p_business_id: businessId,
    p_quote_id: quoteId,
  });
}

export async function getPublicGroupQuote(
  admin: AppSupabaseClient,
  rawToken: string,
): Promise<GroupQuoteDto> {
  const parsed = opaqueQuoteTokenSchema.safeParse(rawToken);
  if (!parsed.success) {
    throw new AppException("not_found");
  }
  return call<GroupQuoteDto>(admin, "get_public_group_quote", {
    p_token_hash: hashQuoteToken(parsed.data),
  });
}

const ACCEPT_REFUSAL_CODES: Record<string, AppErrorCode> = {
  not_found: "not_found",
  quote_expired: "quote_expired",
  invalid_status_transition: "invalid_status_transition",
  rate_limited: "rate_limited",
};

type AcceptRpcEnvelope =
  | { ok: true; quote: GroupQuoteDto }
  | { ok: false; error: string }
  | GroupQuoteDto;

export async function acceptPublicGroupQuote(
  admin: AppSupabaseClient,
  rawToken: string,
  clientIp: string | null,
): Promise<GroupQuoteDto> {
  const parsed = opaqueQuoteTokenSchema.safeParse(rawToken);
  if (!parsed.success) {
    throw new AppException("not_found");
  }
  const result = await call<AcceptRpcEnvelope>(admin, "accept_group_quote", {
    p_token_hash: hashQuoteToken(parsed.data),
    p_client_ip: clientIp,
  });
  if (result && typeof result === "object" && "ok" in result) {
    if (!result.ok) {
      const code = ACCEPT_REFUSAL_CODES[result.error] ?? "internal";
      throw new AppException(code);
    }
    return result.quote;
  }
  return result;
}
