import { z } from "zod";

// One email handed to the worker by public.email_outbox_claim: its claim
// and the data of its template, read by PostgreSQL from the current
// appointment and business at claim time. Wall-clock times (`local*`) come
// from PostgreSQL; the worker never converts an instant to a time zone.

const wallClock = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);

export const emailTypeSchema = z.enum([
  "booking_confirmation",
  "appointment_reminder",
  "appointment_changed",
  "appointment_cancelled",
]);

export type EmailType = z.infer<typeof emailTypeSchema>;

export const emailMessageSchema = z.object({
  to: z.string(),
  from: z.string(),
  replyTo: z.string().optional(),
  subject: z.string(),
  text: z.string(),
  html: z.string(),
  attachments: z
    .array(
      z.object({
        filename: z.string(),
        contentType: z.string(),
        content: z.string(),
      }),
    )
    .optional(),
});

const claimSchema = z.object({
  id: z.uuid(),
  claimId: z.uuid(),
  businessId: z.uuid(),
  attempt: z.number().int().min(1),
  recipient: z.string().min(3).max(254),
  /**
   * The message frozen at its first submission to the provider, when there
   * was one: sent again as is (same request, same idempotency key).
   */
  message: emailMessageSchema.nullable(),
  business: z.object({
    name: z.string().min(1),
    slug: z.string().min(1),
    contactEmail: z.string().nullable(),
    phone: z.string().nullable(),
    location: z.string().nullable(),
    timezone: z.string().min(1),
  }),
});

export const visitEmailSchema = claimSchema.extend({
  type: emailTypeSchema,
  /**
   * Why: an unexpected closure of the business (closure_commit), with the
   * professional's optional words to her customers. Null for any other email.
   */
  notice: z
    .object({
      kind: z.literal("closure"),
      message: z.string().max(500).nullable(),
    })
    .nullish(),
  appointment: z.object({
    id: z.uuid(),
    /** The version the template data was read from (see email_outbox_prepare). */
    version: z.number().int().min(1),
    status: z.string(),
    startsAt: z.string(),
    endsAt: z.string(),
    localStartsAt: wallClock,
    localEndsAt: wallClock,
    serviceName: z.string().min(1),
    durationMinutes: z.number().int().positive(),
    priceCents: z.number().int().min(0),
    currency: z.string().regex(/^[A-Z]{3}$/),
    clientFirstName: z.string().nullable(),
  }),
});

/** Money on its way back to her card; without a visit when none was booked. */
const refundEmailSchema = claimSchema.extend({
  type: z.literal("payment_refunded"),
  refund: z.object({
    cents: z.int().positive(),
    /** What she had paid: more than `cents` when a part is kept. */
    paidCents: z.int().positive(),
    service: z.string().nullable(),
    firstName: z.string().nullable(),
    localStartsAt: wallClock.nullable(),
  }),
  appointment: z.object({
    id: z.uuid().nullable(),
    version: z.int().nullable(),
  }),
});

export const claimedEmailSchema = z.discriminatedUnion("type", [
  visitEmailSchema,
  refundEmailSchema,
]);

export type RefundEmail = z.infer<typeof refundEmailSchema>;
/** About a visit: the confirmation, its reminder, a change, a cancellation. */
export type ClaimedEmail = z.infer<typeof visitEmailSchema>;

/** The claim of an item whose data could not be parsed (released as failed). */
export const claimIdentitySchema = z.object({
  id: z.uuid(),
  claimId: z.uuid(),
});
