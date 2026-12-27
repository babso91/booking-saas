import "server-only";

import { AppException } from "@/lib/errors";
import { databaseException } from "@/lib/supabase/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";

import { generateGiftCardCode } from "../lib/gift-code";
import type {
  GiftCardDto,
  IssueGiftCardInput,
  RedeemGiftCardInput,
  ReviewSettingsDto,
  ReviewSettingsInput,
} from "../schemas/growth";

export const DEFAULT_REVIEW_SETTINGS: ReviewSettingsDto = {
  enabled: false,
  googleReviewUrl: null,
  delayHours: 24,
  customMessage: null,
};

type UntypedSupabase = {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (
        column: string,
        value: string,
      ) => {
        maybeSingle: () => Promise<{ data: unknown; error: unknown }>;
        order: (
          column: string,
          opts: { ascending: boolean },
        ) => {
          limit: (n: number) => Promise<{ data: unknown; error: unknown }>;
        };
      };
    };
  };
  rpc: (
    fn: string,
    args?: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: unknown }>;
};

type RawCardRow = {
  id: string;
  code: string;
  initial_amount_cents: number;
  remaining_amount_cents: number;
  currency: string;
  buyer_name: string;
  recipient_name: string;
  recipient_email: string | null;
  personal_message: string | null;
  status: "active" | "depleted" | "voided";
  expires_at: string;
  created_at: string;
};

type RawReviewRow = {
  enabled: boolean;
  google_review_url: string | null;
  delay_hours: number;
  custom_message: string | null;
};

export async function listBusinessGiftCards(
  client: AppSupabaseClient,
  businessId: string,
): Promise<GiftCardDto[]> {
  const db = client as unknown as UntypedSupabase;
  const { data, error } = await db
    .from("gift_cards")
    .select(
      "id, code, initial_amount_cents, remaining_amount_cents, currency, buyer_name, recipient_name, recipient_email, personal_message, status, expires_at, created_at",
    )
    .eq("business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    throw databaseException(error as never);
  }

  const rows = (Array.isArray(data) ? data : []) as RawCardRow[];
  return rows.map((row) => ({
    id: row.id,
    code: row.code,
    initialAmountCents: row.initial_amount_cents,
    remainingAmountCents: row.remaining_amount_cents,
    currency: row.currency,
    buyerName: row.buyer_name,
    recipientName: row.recipient_name,
    recipientEmail: row.recipient_email,
    personalMessage: row.personal_message,
    status: row.status,
    expiresAt: new Date(row.expires_at).toISOString(),
    createdAt: new Date(row.created_at).toISOString(),
  }));
}

export async function issueGiftCard(
  client: AppSupabaseClient,
  businessId: string,
  input: IssueGiftCardInput,
): Promise<GiftCardDto> {
  const db = client as unknown as UntypedSupabase;
  const code = generateGiftCardCode();

  const { data, error } = await db.rpc("issue_gift_card", {
    p_business_id: businessId,
    p_code: code,
    p_amount_cents: input.amountCents,
    p_buyer_name: input.buyerName,
    p_recipient_name: input.recipientName,
    p_recipient_email: input.recipientEmail ?? null,
    p_personal_message: input.personalMessage ?? null,
    p_valid_months: input.validMonths,
    p_request_id: input.requestId,
  });

  if (error) {
    throw databaseException(error as never);
  }

  const card = data as GiftCardDto | null;
  if (!card) {
    throw new AppException("internal", {
      message: "Gift card issuance returned no data.",
    });
  }

  return {
    ...card,
    expiresAt: new Date(card.expiresAt).toISOString(),
    createdAt: new Date(card.createdAt).toISOString(),
  };
}

export async function redeemGiftCard(
  client: AppSupabaseClient,
  businessId: string,
  input: RedeemGiftCardInput,
): Promise<{
  giftCardId: string;
  remainingAmountCents: number;
  status: "active" | "depleted" | "voided";
  replayed: boolean;
}> {
  const db = client as unknown as UntypedSupabase;
  const { data, error } = await db.rpc("redeem_gift_card", {
    p_business_id: businessId,
    p_gift_card_id: input.giftCardId,
    p_amount_cents: input.amountCents,
    p_request_id: input.requestId,
    p_appointment_id: input.appointmentId ?? null,
    p_note: input.note ?? null,
  });

  if (error) {
    throw databaseException(error as never);
  }

  const row = data as {
    giftCardId: string;
    remainingAmountCents: number;
    status: "active" | "depleted" | "voided";
    replayed: boolean;
  } | null;

  if (!row) {
    throw new AppException("internal", {
      message: "Gift card redemption returned no data.",
    });
  }
  return row;
}

export async function voidGiftCard(
  client: AppSupabaseClient,
  businessId: string,
  giftCardId: string,
): Promise<{ giftCardId: string; status: "voided" }> {
  const db = client as unknown as UntypedSupabase;
  const { data, error } = await db.rpc("void_gift_card", {
    p_business_id: businessId,
    p_gift_card_id: giftCardId,
  });

  if (error) {
    throw databaseException(error as never);
  }

  const row = data as { giftCardId: string; status: "voided" } | null;
  if (!row) {
    throw new AppException("internal", {
      message: "Gift card void returned no data.",
    });
  }
  return row;
}

export async function getBusinessReviewSettings(
  client: AppSupabaseClient,
  businessId: string,
): Promise<ReviewSettingsDto> {
  const db = client as unknown as UntypedSupabase;
  const { data, error } = await db
    .from("business_review_settings")
    .select("enabled, google_review_url, delay_hours, custom_message")
    .eq("business_id", businessId)
    .maybeSingle();

  if (error) {
    throw databaseException(error as never);
  }

  const row = data as RawReviewRow | null;
  if (!row) return DEFAULT_REVIEW_SETTINGS;

  return {
    enabled: Boolean(row.enabled),
    googleReviewUrl: row.google_review_url,
    delayHours: row.delay_hours ?? 24,
    customMessage: row.custom_message,
  };
}

export async function saveBusinessReviewSettings(
  client: AppSupabaseClient,
  businessId: string,
  input: ReviewSettingsInput,
): Promise<ReviewSettingsDto> {
  const db = client as unknown as UntypedSupabase;
  const { data, error } = await db.rpc("upsert_business_review_settings", {
    p_business_id: businessId,
    p_enabled: input.enabled,
    p_google_review_url: input.googleReviewUrl ?? null,
    p_delay_hours: input.delayHours,
    p_custom_message: input.customMessage ?? null,
  });

  if (error) {
    throw databaseException(error as never);
  }

  const row = data as ReviewSettingsDto | null;
  if (!row) {
    throw new AppException("internal", {
      message: "Review settings update returned no data.",
    });
  }
  return row;
}
