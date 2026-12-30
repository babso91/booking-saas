import { z } from "zod";

import type { OptionSnapshot } from "@/features/catalog/model";
import { createPublicBookingSchema } from "@/features/appointments/schemas/public-booking";

export const MAX_PHOTOS_PER_REQUEST = 4;
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024; // 2 MB per photo
export const ALLOWED_PHOTO_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type AllowedPhotoMimeType = (typeof ALLOWED_PHOTO_MIME_TYPES)[number];

export type BookingRequestStatus =
  "pending" | "approved" | "declined" | "expired";

const optionalTrimmed = (max: number) =>
  z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().trim().max(max).optional(),
  );

/** The body of a booking (startsAt, options, travel...), and what she explains. */
export const createBookingRequestSchema = createPublicBookingSchema
  .omit({ quoteRef: true, marketingConsent: true, referralCode: true })
  .extend({ projectBrief: optionalTrimmed(2000) });

export type CreateBookingRequestInput = z.output<
  typeof createBookingRequestSchema
>;

export const approveBookingRequestSchema = z.object({
  bookingRequestId: z.uuid(),
  durationMinutes: z
    .number()
    .int()
    .min(5, "Durée minimum : 5 min.")
    .max(720, "Durée maximum : 12 h.")
    .optional(),
  /** Never more than what was asked: `booking_request_terms_changed`. */
  priceCents: z
    .number()
    .int()
    .min(0, "Le prix ne peut pas être négatif.")
    .max(2_147_483_647)
    .optional(),
  proResponseNote: optionalTrimmed(1000),
});

export type ApproveBookingRequestInput = z.output<
  typeof approveBookingRequestSchema
>;

export const declineBookingRequestSchema = z.object({
  bookingRequestId: z.uuid(),
  reason: optionalTrimmed(500),
});

export type DeclineBookingRequestInput = z.output<
  typeof declineBookingRequestSchema
>;

export type BookingRequestPhotoDto = {
  id: string;
  storagePath: string;
  mimeType: AllowedPhotoMimeType;
  sizeBytes: number;
  position: number;
  signedUrl: string | null;
};

export type BookingRequestDto = {
  id: string;
  status: BookingRequestStatus;
  serviceId: string;
  serviceName: string;
  requestedStartsAt: string;
  requestedDurationMinutes: number;
  requestedPriceCents: number;
  currency: string;
  client: {
    firstName: string;
    lastName: string | null;
    displayName: string;
    email: string;
    phone: string | null;
  };
  projectBrief: string | null;
  /** The slot is held until then; unanswered, the request lapses. */
  expiresAt: string | null;
  options: OptionSnapshot[];
  /** Home visit, only while the request waits; the fee comes on top of the price. */
  travel: {
    address: string;
    postalCode: string;
    city: string | null;
    feeCents: number;
  } | null;
  approvedStartsAt: string | null;
  approvedDurationMinutes: number | null;
  approvedPriceCents: number | null;
  proResponseNote: string | null;
  declineReason: string | null;
  appointmentId: string | null;
  photos: BookingRequestPhotoDto[];
  createdAt: string;
};
