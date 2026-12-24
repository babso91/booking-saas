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
      /** The rest can be paid online too, once the visit has begun. */
      balanceOnline: z.boolean().optional(),
    })
    .and(amount),
  // The whole price when booking, whatever options and offers make it.
  z.object({
    mode: z.literal("deposit"),
    label: z.literal("total"),
    unit: z.literal("percent"),
    value: z.literal(100),
  }),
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
export const balanceSchema = z.object({
  paymentId: z.uuid(),
  account: holdSchema.shape.account,
  amount: z.int().positive(),
});
export type BalanceCheckoutDto = z.infer<typeof balanceSchema> & {
  clientSecret: string;
};
/** What her customer can still pay online; null: nothing, or not now. */
export type BalanceDto = {
  /** The whole visit, travel fee included. */
  totalCents: number;
  dueCents: number | null;
  paidCents: number;
  refunding: boolean;
};
export type CheckoutDto = z.infer<typeof holdSchema> & { clientSecret: string };
