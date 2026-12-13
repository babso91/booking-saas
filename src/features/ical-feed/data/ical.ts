import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { AppException } from "@/lib/errors";
import { databaseException } from "@/lib/supabase/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";

import type { IcalEventInput } from "../lib/ical-builder";

export type IcalFeedStatusDto = {
  enabled: boolean;
  rotatedAt: string | null;
  lastFetchedAt: string | null;
};

export type IcalFeedPayloadDto = {
  businessName: string;
  timezone: string;
  events: IcalEventInput[];
};

const RAW_TOKEN_RE = /^[0-9a-f]{64}$/;

export function hashIcalToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export function generateRawIcalToken(): string {
  return randomBytes(32).toString("hex");
}

export function isValidRawIcalToken(rawToken: string): boolean {
  return RAW_TOKEN_RE.test(rawToken);
}

type UntypedSupabase = {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (
        column: string,
        value: string,
      ) => {
        maybeSingle: () => Promise<{ data: unknown; error: unknown }>;
      };
    };
  };
  rpc: (
    fn: string,
    args?: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: unknown }>;
};

export async function getBusinessIcalFeedStatus(
  client: AppSupabaseClient,
  businessId: string,
): Promise<IcalFeedStatusDto> {
  const db = client as unknown as UntypedSupabase;
  const { data, error } = await db
    .from("business_ical_feeds")
    .select("enabled, rotated_at, last_fetched_at")
    .eq("business_id", businessId)
    .maybeSingle();

  if (error) {
    throw databaseException(error as never);
  }

  const row = data as {
    enabled: boolean;
    rotated_at: string;
    last_fetched_at: string | null;
  } | null;

  if (!row) {
    return { enabled: false, rotatedAt: null, lastFetchedAt: null };
  }

  return {
    enabled: Boolean(row.enabled),
    rotatedAt: new Date(row.rotated_at).toISOString(),
    lastFetchedAt: row.last_fetched_at
      ? new Date(row.last_fetched_at).toISOString()
      : null,
  };
}

export async function rotateBusinessIcalFeed(
  client: AppSupabaseClient,
  businessId: string,
): Promise<{ rawToken: string; rotatedAt: string }> {
  const rawToken = generateRawIcalToken();
  const tokenHash = hashIcalToken(rawToken);

  const db = client as unknown as UntypedSupabase;
  const { data, error } = await db.rpc("rotate_business_ical_feed", {
    p_business_id: businessId,
    p_token_hash: tokenHash,
  });

  if (error) {
    throw databaseException(error as never);
  }

  const row = data as { rotatedAt: string } | null;
  if (!row) {
    throw new AppException("internal", {
      message: "iCal feed rotation returned no data.",
    });
  }

  return {
    rawToken,
    rotatedAt: new Date(row.rotatedAt).toISOString(),
  };
}

export async function revokeBusinessIcalFeed(
  client: AppSupabaseClient,
  businessId: string,
): Promise<{ enabled: false }> {
  const db = client as unknown as UntypedSupabase;
  const { error } = await db.rpc("revoke_business_ical_feed", {
    p_business_id: businessId,
  });

  if (error) {
    throw databaseException(error as never);
  }

  return { enabled: false };
}

/** Service-role only: loads confirmed events for a valid bearer token. */
export async function loadIcalFeedByToken(
  adminClient: AppSupabaseClient,
  rawToken: string,
): Promise<IcalFeedPayloadDto | null> {
  if (!isValidRawIcalToken(rawToken)) {
    return null;
  }

  const db = adminClient as unknown as UntypedSupabase;
  const { data, error } = await db.rpc("get_ical_feed_appointments", {
    p_token_hash: hashIcalToken(rawToken),
  });

  if (error) {
    throw databaseException(error as never);
  }

  if (!data) return null;
  const row = data as IcalFeedPayloadDto;
  return {
    businessName: row.businessName,
    timezone: row.timezone,
    events: Array.isArray(row.events) ? row.events : [],
  };
}
