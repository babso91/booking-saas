import { z } from "zod";
import { createPublicBookingSchema } from "@/features/appointments/schemas/public-booking";

const amount = z.union([
  z.object({ unit: z.literal("cents"), value: z.int().min(50).max(99999999) }),
  z.object({ unit: z.literal("percent"), value: z.int().min(1).max(100) }),
]);
export const paymentRuleSchema = z.union([
  z.object({ mode: z.literal("none") }),
  z
    .object({
      mode: z.literal("card_hold"),
      label: z.literal("fee"),
      delayDays: z.int().min(0).max(30),
      automatic: z.boolean(),
    })
    .and(amount),
  z
    .object({
      mode: z.literal("deposit"),
      label: z.enum(["acompte", "arrhes"]),
    })
    .and(amount),
]);
export type PaymentRule = z.infer<typeof paymentRuleSchema>;
export const checkoutSchema = z.strictObject({
  booking: createPublicBookingSchema,
  revision: z.uuid(),
  acceptedCents: z.int().min(50).max(99999999),
  accepted: z.literal(true),
});
export type CheckoutInput = z.infer<typeof checkoutSchema>;
export const holdSchema = z.object({
  checkoutId: z.uuid(),
  account: z.string().regex(/^acct_[A-Za-z0-9]+$/),
  amount: z.int().positive(),
  mode: z.enum(["card_hold", "deposit"]),
  expiresAt: z.iso.datetime({ offset: true }),
});
export type CheckoutDto = z.infer<typeof holdSchema> & { clientSecret: string };
