import "server-only";

import type {
  OfferInput,
  OfferQuoteInput,
  PromotionInput,
} from "@/features/offers-server/schemas";
import { AppException } from "@/lib/errors";
import { databaseException } from "@/lib/supabase/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";
import { readBusinessTime } from "@/lib/time/business-time";

// Offers, codes and the quote tied to the chosen slot
// (docs/OFFER_QUOTE_CONTRACT.md). The browser never computes the price it
// confirms: it shows this quote and sends its reference to the booking.

export type OfferQuoteDto = {
  quoteRef: string;
  startsAt: string;
  baseCents: number;
  optionsCents: number;
  discountCents: number;
  totalCents: number;
  currency: string;
  durationMinutes: number;
  depositCents: number | null;
  validUntil: string;
  discountLabel: string | null;
  discountSource: "offer" | "code" | null;
};

/** One of the two reductions is always null, never both. */
export type PromotionDto = {
  id: string;
  kind: "offer" | "code";
  code: string | null;
  label: string;
  percentOff: number | null;
  amountOffCents: number | null;
  /** null: every service. */
  serviceIds: string[] | null;
  validUntil: string | null;
  /** ISO days, 1 Monday … 7 Sunday; null: any. */
  weekdays: number[] | null;
  localStartMinute: number | null;
  localEndMinute: number | null;
  quotaLimit: number | null;
  quotaUsed: number;
  state: "active" | "paused";
  version: number;
};

/** The same, with the last civil day it can be booked, for her screen. */
export type OfferDto = PromotionDto & { lastDay: string | null };
export type OffersBook = {
  /** The business's civil date now. */
  today: string;
  currency: string;
  services: { id: string; name: string; priceCents: number; active: boolean }[];
  offers: OfferDto[];
};

export async function getOfferQuote(
  service: AppSupabaseClient,
  input: OfferQuoteInput,
  clientIp: string,
): Promise<OfferQuoteDto> {
  const { data, error } = await service.rpc("offer_quote", {
    p_slug: input.slug,
    p_service_id: input.serviceId,
    p_option_choice_ids: input.optionChoiceIds,
    p_starts_at: input.startsAt,
    p_coupon: (input.coupon ?? null) as string,
    p_client_ip: clientIp,
  });
  if (error) throw databaseException(error);
  // A refused code is answered, not raised, so that it stays logged.
  if ((data as { error?: string }).error === "coupon_refused") {
    throw new AppException("coupon_refused");
  }
  return data as unknown as OfferQuoteDto;
}

export async function listPromotions(
  client: AppSupabaseClient,
  businessId: string,
): Promise<PromotionDto[]> {
  const { data, error } = await client.rpc("promotion_list", {
    p_business_id: businessId,
  });
  if (error) throw databaseException(error);
  return data as unknown as PromotionDto[];
}

/** Everything her room of offers shows, days read from PostgreSQL. */
export async function readOffers(
  client: AppSupabaseClient,
  businessId: string,
): Promise<OffersBook> {
  const [promotions, services, settings] = await Promise.all([
    listPromotions(client, businessId),
    client
      .from("services")
      .select("id, name, price_cents, active")
      .eq("business_id", businessId)
      .order("display_order"),
    client
      .from("business_settings")
      .select("currency")
      .eq("business_id", businessId)
      .maybeSingle(),
  ]);
  if (services.error) throw databaseException(services.error);
  // The end is excluded: the last day is the one of the instant before.
  const lastInstant = (until: string) => new Date(Date.parse(until) - 1);
  const time = await readBusinessTime(client, businessId, {
    instants: promotions.flatMap(({ validUntil }) =>
      validUntil ? [lastInstant(validUntil)] : [],
    ),
  });
  return {
    today: time.today,
    currency: settings.data?.currency ?? "EUR",
    services: services.data.map(({ price_cents, ...service }) => ({
      ...service,
      priceCents: price_cents,
    })),
    offers: promotions.map((promotion) => ({
      ...promotion,
      lastDay: promotion.validUntil
        ? time.wall(lastInstant(promotion.validUntil)).local.slice(0, 10)
        : null,
    })),
  };
}

/** Her form names a last day; PostgreSQL says when that day ends. */
export async function createOffer(
  client: AppSupabaseClient,
  businessId: string,
  { lastDay, ...input }: OfferInput,
): Promise<OfferDto> {
  if (!lastDay)
    return {
      ...(await createPromotion(client, businessId, input)),
      lastDay: null,
    };
  const time = await readBusinessTime(client, businessId, { dates: [lastDay] });
  if (lastDay < time.today) throw new AppException("validation_error");
  const promotion = await createPromotion(client, businessId, {
    ...input,
    validUntil: time.day(lastDay).endsAt,
  });
  return { ...promotion, lastDay };
}

export async function createPromotion(
  client: AppSupabaseClient,
  businessId: string,
  input: PromotionInput,
): Promise<PromotionDto> {
  const { data, error } = await client.rpc("promotion_create", {
    p_business_id: businessId,
    p_input: input,
  });
  if (error) throw databaseException(error);
  return data as unknown as PromotionDto;
}

export async function setPromotionState(
  client: AppSupabaseClient,
  businessId: string,
  input: { promotionId: string; state: string; expectedVersion: number },
): Promise<PromotionDto> {
  const { data, error } = await client.rpc("promotion_set_state", {
    p_business_id: businessId,
    p_promotion_id: input.promotionId,
    p_state: input.state,
    p_expected_version: input.expectedVersion,
  });
  if (error) throw databaseException(error);
  return data as unknown as PromotionDto;
}
