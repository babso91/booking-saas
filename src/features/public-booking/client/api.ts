import type { PublicBookingDto } from "@/features/appointments/data/public-booking";
import type { SlotDto } from "@/features/availability/data/slots";
import type {
  PublicBusinessDto,
  PublicServiceDto,
} from "@/features/businesses/data/public-business";
import type { PublicBookingRequestCreatedDto } from "@/features/booking-requests/data/requests";
import type { PublicQuote } from "@/features/catalog/data/catalog";
import type { PublicCatalog } from "@/features/catalog/model";
import type { CheckoutDto } from "@/features/client-payments/contracts";
import type { OfferQuoteDto } from "@/features/offers-server/data";
import type {
  PublicTravelConfigDto,
  ServiceAddressInput,
} from "@/features/travel-zones/schemas/travel";
import type { WaitlistRequestInput } from "@/features/waitlist-server/schemas";
import type { AppErrorCode } from "@/lib/errors";

// The public booking routes (docs/PUBLIC_BOOKING_CONTRACT.md), called from
// the browser. Never throws: every outcome is a result. `network` means the
// request never got a readable answer (offline, timeout, cut connection):
// for a booking that is ambiguous, the booking may exist.

export type PublicBusiness = PublicBusinessDto;
export type PublicService = PublicServiceDto;
export type Slot = SlotDto;
export type Booking = PublicBookingDto;

/** A request she answers first: not an appointment yet. */
export type AskedBooking = PublicBookingRequestCreatedDto;

export type Quote = PublicQuote;

/**
 * Slots of one day and the quote they are for: the price and duration the
 * server books for these answers, from the same read of the catalogue.
 */
export type Availability = {
  date: string;
  timezone: string;
  slots: Slot[];
  quote: Quote;
};

export type BookingErrorCode = AppErrorCode | "network";

export type BookingError = {
  code: BookingErrorCode;
  fieldErrors?: Record<string, string[]>;
};

export type ApiResult<T> =
  /** `serverNow`: the server's clock at this answer, when it gave it. */
  | { ok: true; data: T; serverNow?: number }
  | { ok: false; error: BookingError };

/** The booking body, as POST /api/bookings expects it. */
export type BookingCommand = {
  slug: string;
  serviceId: string;
  startsAt: string;
  firstName: string;
  lastName?: string;
  email: string;
  phone?: string;
  /** One answer per answered group (none: the service alone). */
  optionChoiceIds?: string[];
  /** What she was shown: if the server comes to another, nothing is booked. */
  expectedPriceCents?: number;
  expectedDurationMinutes?: number;
  /** An offer or a code: the price is this quote's total (use-offer.ts). */
  quoteRef?: string;
  /** From a referral link: attributes the visit, never changes nor fails it. */
  referralCode?: string;
  /** Client home address when booking a mobile/at-home service. */
  travel?: ServiceAddressInput;
  /** What the person explains, for a service on approval only. */
  projectBrief?: string;
};

/** Longest wait for a read, then for a booking, before saying so. */
export const READ_TIMEOUT_MS = 15_000;
export const BOOKING_TIMEOUT_MS = 20_000;
/** Photos go up with it, on a phone's network. */
export const PHOTOS_TIMEOUT_MS = 60_000;

async function request<T>(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<ApiResult<T>> {
  const controller = new AbortController();
  const outer = init.signal;
  const abort = () => controller.abort();
  outer?.addEventListener("abort", abort);
  const timer = setTimeout(abort, timeoutMs);
  try {
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        signal: controller.signal,
        cache: "no-store",
      });
    } catch {
      return { ok: false, error: { code: "network" } };
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      // Cut while reading, or not our JSON (proxy page): no usable answer.
      return { ok: false, error: { code: "network" } };
    }
    const payload = body as {
      data?: T;
      error?: { code?: unknown; fieldErrors?: Record<string, string[]> };
    } | null;
    if (response.ok && payload?.data !== undefined) {
      const serverNow = Date.parse(response.headers.get("date") ?? "");
      return {
        ok: true,
        data: payload.data,
        ...(Number.isFinite(serverNow) ? { serverNow } : {}),
      };
    }
    const code = payload?.error?.code;
    return {
      ok: false,
      error: {
        code: typeof code === "string" ? (code as AppErrorCode) : "internal",
        ...(payload?.error?.fieldErrors
          ? { fieldErrors: payload.error.fieldErrors }
          : {}),
      },
    };
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener("abort", abort);
  }
}

const businessUrl = (slug: string) =>
  `/api/public/businesses/${encodeURIComponent(slug)}`;

/** The public profile, its active services and its catalogue. */
export function fetchPublicBusiness(slug: string, signal?: AbortSignal) {
  return request<{
    business: PublicBusiness;
    services: PublicService[];
    catalog: PublicCatalog;
    travelConfig?: PublicTravelConfigDto | null;
  }>(businessUrl(slug), { method: "GET", signal }, READ_TIMEOUT_MS);
}

/** Real slots of one civil day, in the business time zone. */
export function fetchAvailability(
  slug: string,
  serviceId: string,
  date: string,
  optionChoiceIds: string[],
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({ serviceId, date });
  if (optionChoiceIds.length > 0)
    query.set("optionChoiceIds", optionChoiceIds.join(","));
  return request<Availability>(
    `${businessUrl(slug)}/availability?${query}`,
    { method: "GET", signal },
    READ_TIMEOUT_MS,
  );
}

export type CalendarAvailabilityDay = {
  date: string;
  slots: Pick<Slot, "startsAt" | "localStartsAt">[];
};

export function fetchAvailabilityCalendar(
  slug: string,
  serviceId: string,
  from: string,
  through: string,
  optionChoiceIds: string[],
  signal: AbortSignal,
) {
  const query = new URLSearchParams({ serviceId, date: from, through });
  if (optionChoiceIds.length)
    query.set("optionChoiceIds", optionChoiceIds.join(","));
  return request<{ days: CalendarAvailabilityDay[] }>(
    `${businessUrl(slug)}/availability?${query}`,
    { method: "GET", signal },
    READ_TIMEOUT_MS,
  );
}

export type OfferQuote = OfferQuoteDto;

/** The price of one slot with a code, or the best offer: books nothing. */
export function postOfferQuote(
  slug: string,
  input: {
    serviceId: string;
    optionChoiceIds: string[];
    startsAt: string;
    coupon?: string;
  },
) {
  return request<OfferQuote>(
    `${businessUrl(slug)}/offer-quote`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    READ_TIMEOUT_MS,
  );
}

/** One booking: idempotent by `requestId` (same id + same body = replay). */
export function postBooking(command: BookingCommand, requestId: string) {
  return request<{ booking: Booking }>(
    "/api/bookings",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...command, requestId }),
    },
    BOOKING_TIMEOUT_MS,
  );
}

/** One request to be approved: same idempotence as a booking. */
export function postBookingRequest(
  command: BookingCommand,
  photos: Blob[],
  requestId: string,
) {
  const body = JSON.stringify({ ...command, requestId });
  if (photos.length === 0)
    return request<{ bookingRequest: AskedBooking }>(
      "/api/public/booking-requests",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      },
      BOOKING_TIMEOUT_MS,
    );
  const form = new FormData();
  form.set("request", body);
  photos.forEach((photo, index) =>
    form.append("photos", photo, `photo-${index + 1}.jpg`),
  );
  return request<{ bookingRequest: AskedBooking }>(
    "/api/public/booking-requests",
    { method: "POST", body: form },
    PHOTOS_TIMEOUT_MS,
  );
}

/**
 * What this service asks to be booked online (docs/CLIENT_PAYMENTS_CONNECT.md):
 * a payment now, or a card kept for a fee that may never be taken.
 */
export type PaymentPolicy = {
  unit: "cents" | "percent";
  value: number;
  /** The version of the rule: accepted as read, refused once it changed. */
  revision: string;
} & (
  | {
      mode: "deposit";
      label: "acompte" | "arrhes" | "total";
      balanceOnline?: boolean;
      /** % kept if the customer cancels in time; too late, or is absent. */
      keepOnTime?: number;
      keepLate?: number;
      /** In time: until this many minutes before the start. */
      cancelLeadMinutes?: number;
    }
  | { mode: "card_hold"; label: "fee"; delayDays: number; automatic: boolean }
);

export type Checkout = CheckoutDto;

export type CheckoutState =
  | "pending"
  | "committing"
  | "confirmed"
  | "expired"
  | "refund_due"
  | "refunded";

/** Its payment rule; `mode: "none"` books as usual. */
export function fetchPaymentPolicy(slug: string, serviceId: string) {
  return request<PaymentPolicy | { mode: "none" }>(
    `/api/client-payments/policy?${new URLSearchParams({ slug, serviceId })}`,
    { method: "GET" },
    READ_TIMEOUT_MS,
  );
}

const post = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export type WaitlistCommand = Omit<WaitlistRequestInput, "requestId">;

/** On the waiting list: nothing is held, an e-mail asks to confirm first. */
export function postWaitlistRequest(
  command: WaitlistCommand,
  requestId: string,
) {
  return request<{ activeUntil: string }>(
    "/api/waitlist/requests",
    post({ ...command, requestId }),
    BOOKING_TIMEOUT_MS,
  );
}

/**
 * Holds the slot while she pays: same request id and body, same checkout.
 * Nothing is booked nor taken by this call.
 */
export function postCheckout(
  command: BookingCommand,
  requestId: string,
  revision: string,
  acceptedCents: number,
) {
  return request<Checkout>(
    "/api/client-payments/checkout",
    post({
      booking: { ...command, requestId },
      revision,
      acceptedCents,
      accepted: true,
    }),
    BOOKING_TIMEOUT_MS,
  );
}

/** Where a checkout stands: only `confirmed` is an appointment. */
export function postCheckoutStatus(
  checkoutId: string,
  requestId: string,
  referralCode?: string,
) {
  return request<{ state: CheckoutState; appointmentId: string | null }>(
    "/api/client-payments/status",
    post({ checkoutId, requestId, referralCode }),
    READ_TIMEOUT_MS,
  );
}

/** She gives it up: `released` tells whether its slot is free again. */
export function postCheckoutRelease(checkoutId: string, requestId: string) {
  return request<{ released: boolean }>(
    "/api/client-payments/release",
    post({ checkoutId, requestId }),
    BOOKING_TIMEOUT_MS,
  );
}
