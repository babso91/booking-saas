import { z } from "zod";

import { businessSlugSchema } from "@/features/businesses/schemas/slug";
import { optionChoiceIdsSchema } from "@/features/catalog/schemas";
import { serviceAddressInputSchema } from "@/features/travel-zones/schemas/travel";

const optionalText = <T extends z.ZodType<string | undefined>>(schema: T) =>
  z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() === "" ? undefined : value,
    schema,
  );

// Same rules as public.create_public_booking, which re-validates everything:
// this schema only gives the frontend precise field errors.
export const createPublicBookingSchema = z.object({
  slug: businessSlugSchema,
  serviceId: z.uuid(),
  startsAt: z.iso.datetime({ offset: true }),
  firstName: z.string().trim().min(1, "Le prénom est obligatoire.").max(120),
  lastName: optionalText(z.string().trim().max(120).optional()),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .pipe(z.email("Adresse email invalide.")),
  /** One per booking form: a retry of the same booking never books twice. */
  requestId: z.uuid(),
  /**
   * The answers chosen for the service's options, one per answered group.
   * Absent: none (a client written before options books as it always did).
   * The price and the duration are always the server's.
   */
  optionChoiceIds: optionChoiceIdsSchema.default([]),
  /**
   * What she was shown (optional): if the server's price or duration
   * differs, nothing is booked (`quote_changed`).
   */
  expectedPriceCents: z.number().int().min(0).max(2_147_483_647).optional(),
  expectedDurationMinutes: z.number().int().min(5).max(720).optional(),
  /**
   * Her own marketing choices, ticked with this booking (two independent
   * boxes, never pre-ticked; docs/MARKETING_CONSENT_CONTRACT.md): the
   * versions of the texts she was shown. Never a condition of the booking.
   */
  marketingConsent: z
    .object({
      email: z.boolean().optional(),
      sms: z.boolean().optional(),
      versions: z.object({
        email: z.string().max(64).optional(),
        sms: z.string().max(64).optional(),
        information: z.string().max(64),
        notice: z.string().max(64),
      }),
    })
    .optional()
    .catch(undefined),
  /**
   * The code of the referral link she came from (docs/LOYALTY_TIERS_CONTRACT.md).
   * Never fails the booking: an unknown or expired code books without
   * attribution.
   */
  referralCode: z
    .string()
    .regex(/^[A-Za-z0-9_-]{22}$/)
    .optional()
    .catch(undefined),
  /**
   * Her quote for this slot (docs/OFFER_QUOTE_CONTRACT.md): the booking
   * takes its total, checked again (`quote_changed`, `offer_unavailable`).
   */
  quoteRef: z
    .string()
    .regex(/^[A-Za-z0-9_-]{16}$/)
    .optional(),
  phone: optionalText(
    z
      .string()
      .trim()
      .regex(/^\+?[0-9 ().-]{6,30}$/, "Numéro de téléphone invalide.")
      .optional(),
  ),
  /** Optional field/mobile intervention address (validated against day tour zones server-side). */
  travel: serviceAddressInputSchema.optional(),
});

/** Without `optionChoiceIds`: none (the shape callers had before options). */
export type CreatePublicBookingInput = Omit<
  z.output<typeof createPublicBookingSchema>,
  "optionChoiceIds"
> & { optionChoiceIds?: string[] };
