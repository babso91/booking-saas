import "server-only";

import type { CreatePublicBookingInput } from "@/features/appointments/schemas/public-booking";
import type { OptionSnapshot } from "@/features/catalog/model";
import { AppException } from "@/lib/errors";
import { databaseException } from "@/lib/supabase/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";

export type PublicBookingDto = {
  appointmentId: string;
  /** UTC instants (ISO 8601). */
  startsAt: string;
  endsAt: string;
  timezone: string;
  serviceName: string;
  /** Totals: the service plus the answers chosen. */
  durationMinutes: number;
  priceCents: number;
  /** The answers chosen, as booked (empty without options). */
  options: OptionSnapshot[];
  currency: string;
  businessName: string;
  /** `confirmed`, or the current status when a retry finds a later change. */
  status: string;
  /** true: this request had already booked; nothing new was written. */
  replayed: boolean;
};

/**
 * Creates a public booking through `public.create_public_booking_with_travel`
 * (`create_public_booking` plus a home visit's address), a single
 * transaction that re-validates the slot, finds or creates the client within
 * the business, inserts the appointment and queues the confirmation email
 * (outbox only). Double booking is ultimately prevented by the
 * `appointments_no_overlap` exclusion constraint and surfaces as
 * `slot_unavailable`. Idempotent by `requestId`; abuse limits per network
 * (`clientIp`, established by the trusted ingress: src/lib/client-identity)
 * and per email.
 *
 * `client` must be the service role (the function is not executable by the
 * public roles): only the public route calls it.
 */
export async function createPublicBooking(
  client: AppSupabaseClient,
  input: CreatePublicBookingInput,
  clientIp: string,
): Promise<PublicBookingDto> {
  // One transaction: a home visit's address and travel fee are written with
  // the appointment, or nothing is (create_public_booking_with_travel).
  const { data, error } = await client.rpc(
    "create_public_booking_with_travel",
    {
      p_slug: input.slug,
      p_service_id: input.serviceId,
      p_starts_at: input.startsAt,
      p_first_name: input.firstName,
      p_email: input.email,
      p_request_id: input.requestId,
      p_client_ip: clientIp,
      p_last_name: input.lastName,
      p_phone: input.phone,
      p_option_choice_ids: input.optionChoiceIds ?? [],
      p_expected_price_cents: input.expectedPriceCents,
      p_expected_duration_minutes: input.expectedDurationMinutes,
      p_quote_ref: input.quoteRef,
      p_service_address: input.travel?.address,
      p_service_postal_code: input.travel?.postalCode,
      p_service_city: input.travel?.city,
      p_service_lat: input.travel?.lat,
      p_service_lng: input.travel?.lng,
      p_access_notes: input.travel?.accessNotes,
    },
  );

  if (error) {
    throw databaseException(error);
  }

  const row = data[0];

  if (!row) {
    throw new AppException("internal", { message: "Booking returned no row." });
  }

  return {
    appointmentId: row.appointment_id,
    startsAt: new Date(row.starts_at).toISOString(),
    endsAt: new Date(row.ends_at).toISOString(),
    timezone: row.timezone,
    serviceName: row.service_name,
    durationMinutes: row.duration_minutes,
    priceCents: row.price_cents,
    options: row.options as OptionSnapshot[],
    currency: row.currency,
    businessName: row.business_name,
    status: row.status,
    replayed: row.replayed,
  };
}
