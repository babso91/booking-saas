import { createPublicBooking } from "@/features/appointments/data/public-booking";
import { createPublicBookingSchema } from "@/features/appointments/schemas/public-booking";
import { getPublicBusiness } from "@/features/businesses/data/public-business";
import { kickCalendarOutbound } from "@/features/calendar/data/outbound-kick";
import { requestBookingConsent } from "@/features/marketing-consent/data";
import { claimReferral } from "@/features/loyalty/growth/data";
import { kickEmailOutbox } from "@/features/notifications/data/kick";
import {
  attachAppointmentTravelDetails,
  getPublicTravelConfig,
} from "@/features/travel-zones/data/travel";
import { evaluatePostalCodeForWeekday } from "@/features/travel-zones/lib/travel-matching";
import {
  WEEKDAY_LABELS_FR,
  type PublicTravelConfigDto,
} from "@/features/travel-zones/schemas/travel";
import { AppException, validationException } from "@/lib/errors";
import { trustedClientIp } from "@/lib/client-identity";
import { jsonError, jsonOk, readJsonBody } from "@/lib/http";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { databaseException } from "@/lib/supabase/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";

async function isMobileServiceForBooking(
  client: AppSupabaseClient,
  serviceId: string,
  travelConfig: PublicTravelConfigDto,
): Promise<boolean> {
  if (travelConfig.mobileServiceIds?.includes(serviceId)) {
    return true;
  }
  const { data, error } = await client
    .from("services")
    .select("is_mobile")
    .eq("id", serviceId)
    .maybeSingle();
  if (error) throw databaseException(error);
  return Boolean(data?.is_mobile);
}

// POST /api/bookings — public booking, no client account required.
// Body: { slug, serviceId, startsAt, firstName, lastName?, email, phone?,
//         requestId, marketingConsent?, referralCode? }
// 201 → booking summary (200 with `replayed: true` for a retried request);
// 409 slot_unavailable when the slot was taken meanwhile; 429 rate_limited;
// 503 booking_unavailable when the trusted ingress gave no client address.
export async function POST(request: Request) {
  try {
    // First: no identity from the trusted ingress, no booking.
    const clientIp = trustedClientIp(request);
    const parsed = createPublicBookingSchema.safeParse(
      await readJsonBody(request),
    );

    if (!parsed.success) {
      throw validationException(parsed.error);
    }

    // The booking function is executable by the service role only: this
    // route is the one entry, and the address it passes (established by the
    // trusted ingress) cannot be skipped with the publishable key.
    const service = createAdminSupabaseClient() as AppSupabaseClient;

    // Pre-flight travel validation before creating the appointment so a
    // missing address, missing required access notes, or out-of-sector postal
    // code never creates an orphaned booking.
    const travelConfig = await getPublicTravelConfig(service, parsed.data.slug);
    let isMobileBooking = false;

    if (travelConfig?.enabled) {
      isMobileBooking = await isMobileServiceForBooking(
        service,
        parsed.data.serviceId,
        travelConfig,
      );

      if (isMobileBooking) {
        if (!parsed.data.travel) {
          throw new AppException("validation_error", {
            fieldErrors: {
              travel: [
                "Votre adresse est obligatoire pour réserver cette prestation à domicile.",
              ],
            },
          });
        }
        if (
          travelConfig.requireAccessNotes &&
          !parsed.data.travel.accessNotes?.trim()
        ) {
          throw new AppException("validation_error", {
            fieldErrors: {
              travel: [
                "Les consignes d’accès sont obligatoires pour cette prestation à domicile.",
              ],
            },
          });
        }

        if (travelConfig.zones.length > 0) {
          const business = await getPublicBusiness(service, parsed.data.slug);
          if (business) {
            const localWeekdayName = new Intl.DateTimeFormat("en-US", {
              timeZone: business.timezone,
              weekday: "short",
            }).format(new Date(parsed.data.startsAt));
            const weekdayMap: Record<string, number> = {
              Sun: 0,
              Mon: 1,
              Tue: 2,
              Wed: 3,
              Thu: 4,
              Fri: 5,
              Sat: 6,
            };
            const weekday = weekdayMap[localWeekdayName];
            if (typeof weekday === "number") {
              const check = evaluatePostalCodeForWeekday(
                parsed.data.travel.postalCode,
                weekday,
                travelConfig.zones,
              );
              if (!check.allowed) {
                const allowedLabel = check.allowedWeekdays
                  .map((d) => WEEKDAY_LABELS_FR[d]?.toLowerCase())
                  .filter(Boolean)
                  .join(", ");
                throw new AppException("validation_error", {
                  fieldErrors: {
                    travel: [
                      allowedLabel
                        ? `Ce code postal n’est pas desservi ce jour-là (jours ouverts : ${allowedLabel}).`
                        : "Ce code postal n’est pas couvert par la zone d’intervention.",
                    ],
                  },
                });
              }
            }
          }
        }
      }
    }

    const booking = await createPublicBooking(service, parsed.data, clientIp);

    if (isMobileBooking && parsed.data.travel) {
      let shouldAttachTravel = !booking.replayed;
      if (booking.replayed) {
        const { data: appointmentRow, error: appointmentError } = await service
          .from("appointments")
          .select("service_address")
          .eq("id", booking.appointmentId)
          .maybeSingle();
        if (appointmentError) {
          throw databaseException(appointmentError);
        }
        shouldAttachTravel = !appointmentRow?.service_address;
      }

      if (shouldAttachTravel) {
        await attachAppointmentTravelDetails(
          service,
          booking.appointmentId,
          parsed.data.travel,
        );
      }
    }

    // A referral link's code: claimed once for this booking (a retry says
    // the same). It never fails nor changes the booking; nothing about the
    // referrer is answered.
    if (parsed.data.referralCode) {
      try {
        await claimReferral(
          service,
          parsed.data.referralCode,
          booking.appointmentId,
        );
      } catch {
        console.error("Referral claim failed.");
      }
    }

    // Her marketing choices, after the booking: they never fail nor change
    // it. Her ticked boxes wait for her confirmation from the link sent to
    // her address (double opt-in): a booking proves no mailbox.
    const marketingConsent = parsed.data.marketingConsent
      ? await requestBookingConsent(
          service,
          booking.appointmentId,
          parsed.data.marketingConsent,
        )
      : undefined;

    // The Google mirror and the confirmation email never delay nor fail the
    // booking: they run after the response, from the committed state.
    if (!booking.replayed) {
      kickCalendarOutbound({ appointmentId: booking.appointmentId });
      kickEmailOutbox({ appointmentId: booking.appointmentId });
    }

    return jsonOk(
      marketingConsent ? { booking, marketingConsent } : { booking },
      { status: booking.replayed ? 200 : 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
