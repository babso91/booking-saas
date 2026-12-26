import { z } from "zod";

// Inputs of her plan and billing (docs/PLATFORM_BILLING_CONTRACT.md).

const revision = z.number().int().min(1);

export const quoteChangeSchema = z.object({
  targetPlan: z.enum(["core", "signature"]),
  targetCadence: z.enum(["monthly", "yearly"]),
  expectedSubscriptionRevision: revision,
  promoCode: z.string().trim().max(40).optional(),
});

export const confirmChangeSchema = z.object({
  quoteId: z.string().regex(/^q_[A-Za-z0-9_-]{16}$/),
  expectedRevision: revision,
  operationId: z.uuid(),
});

export const cancelScheduledSchema = z.object({
  commandId: z.uuid(),
  operationId: z.uuid(),
});

export const cancellationSchema = z.object({
  expectedRevision: revision,
  operationId: z.uuid(),
});

const words = z.string().trim().max(500).optional();

/** What the pro says of Higani. Everything is optional: nothing at all is « not now ». */
export const feedbackSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("trial"),
    answer: z.enum(["loved", "mixed", "disliked"]).optional(),
    liked: words,
    disliked: words,
    note: words,
  }),
  z.object({
    kind: z.literal("leaving"),
    answer: z
      .enum(["price", "bookings", "missing", "hard", "closing", "other"])
      .optional(),
    note: words,
  }),
]);

/** A billing event as the provider adapter normalises it (no provider format). */
export const billingEventSchema = z.object({
  eventId: z.string().min(1).max(200),
  kind: z.enum([
    "payment_succeeded",
    "payment_failed",
    "renewal_succeeded",
    "renewal_failed",
  ]),
  sourceVersion: z.number().int().min(1),
  commandId: z.uuid().optional(),
  businessId: z.uuid().optional(),
  amountMinor: z.number().int().min(0).optional(),
  // Kept, not stripped: a payment in another currency is never taken for EUR.
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional(),
  graceDays: z.number().int().min(0).max(30).optional(),
  // The period a renewal pays (the end of the period before).
  renewalOf: z.string().min(1).max(64).optional(),
  // Stripe's period (a payment that starts one, a renewal's new end).
  periodStart: z.iso.datetime().optional(),
  periodEnd: z.iso.datetime().optional(),
  subscriptionId: z
    .string()
    .regex(/^sub_[A-Za-z0-9]{1,100}$/)
    .optional(),
  // Stripe's PDF of the invoice.
  pdfUrl: z
    .string()
    .max(500)
    .regex(/^https:\/\/[a-z0-9.-]+\.stripe\.com\//)
    .optional(),
});
