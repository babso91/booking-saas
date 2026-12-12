import "server-only";

import { z } from "zod";

import {
  domainRoutingEnabled,
  isPlatformHost,
} from "@/features/domains-server/config";
import { getPublicEnv } from "@/lib/env/public";
import { databaseException } from "@/lib/supabase/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";

import { parsePublicCode } from "./address";

/** Her permanent code, for a member of the business. */
export async function readPublicAddress(
  client: AppSupabaseClient,
  businessId: string,
): Promise<{ code: string }> {
  const { data, error } = await client.rpc("business_public_address", {
    p_business_id: businessId,
  });
  if (error) throw databaseException(error);
  return z.object({ code: z.string() }).parse(data);
}

/** Where a scanned code leads now; null when it leads nowhere. */
export async function resolvePublicCode(
  client: AppSupabaseClient,
  value: string,
): Promise<string | null> {
  const code = parsePublicCode(value);
  if (!code) return null;
  const { data, error } = await client.rpc("resolve_public_code", {
    p_code: code,
  });
  if (error) throw databaseException(error);
  const row = data[0];
  if (!row) return null;
  // Never back to one of our own names: that could loop.
  if (row.hostname && domainRoutingEnabled() && !isPlatformHost(row.hostname)) {
    return `https://${row.hostname}/`;
  }
  return new URL(
    `/b/${encodeURIComponent(row.slug)}`,
    getPublicEnv().NEXT_PUBLIC_APP_URL,
  ).toString();
}
