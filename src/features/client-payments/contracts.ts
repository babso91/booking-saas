import { z } from "zod";
import { createPublicBookingSchema } from "@/features/appointments/schemas/public-booking";

const amount = z.union([
  z.object({ unit: z.literal("cents"), value: z.int().min(50).max(99999999) }),
  z.object({ unit: z.literal("percent"), value: z.int().min(1).max(100) }),
]);
const percent = z.int().min(0).max(100);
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
      /** % kept when the customer cancels in time; 100 when absent. */
      keepOnTime: percent.optional(),
    })
    .and(amount),
  // The whole price when booking, whatever options and offers make it.
  z.object({
    mode: z.literal("deposit"),
    label: z.literal("total"),
    unit: z.literal("percent"),
    value: z.literal(100),
    /**
     * % kept when the customer cancels too late or does not come: always
     * chosen. In time, all of it goes back.
     */
    keepLate: percent,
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
  /** Something paid online is on its way back, deposit included. */
  refunding: boolean;
  /** What already went back. */
  refundedCents: number;
  /** The part of it handed over by the professional: not on the card. */
  refundedByHandCents: number;
  /**
   * What goes back and what is kept if the customer cancels now; null when
   * nothing was paid online, or once the visit has begun.
   */
  ifCancelled: { refundCents: number; keptCents: number } | null;
  /**
   * With a card kept: the fee the professional may take if the customer
   * cancels now, 0 while in time. Null: no card kept, or the visit has begun.
   */
  feeIfCancelled: number | null;
};
/** What was paid online for a visit, and where it stands. */
export const onlineMoneySchema = z.array(
  z.object({
    id: z.uuid(),
    /** Null: paid, but the slot was gone. Only in the owner's own list. */
    appointmentId: z.uuid().nullable(),
    label: z.enum(["acompte", "arrhes", "total", "balance", "fee"]),
    /** For a card kept (`fee`): the fee agreed when booking, not taken. */
    amount: z.int().positive(),
    /** False: a test payment. */
    live: z.boolean(),
    /**
     * review: Stripe refused or gave up the refund, to settle by hand.
     * card: nothing was paid, a card is kept for a visit still to come.
     */
    state: z.enum(["held", "refunding", "refunded", "review", "card"]),
    /** What goes, or went, back; null while held. */
    refundCents: z.int().positive().nullable(),
    /**
     * While refunding: Stripe waits for the professional's balance to cover it
     * and then sends it by itself. Never to be paid by hand meanwhile.
     */
    waiting: z.boolean(),
    /** While held: to say before cancelling, or marking an absence. */
    refundIfCustomerCancels: z.int().nonnegative().nullable(),
    refundIfAbsent: z.int().nonnegative().nullable(),
    /**
     * For a card: the fee the owner may then ask in « Ton argent »; 0 when the
     * customer is still in time. Never taken by itself after such a
     * cancellation, and never when the professional cancels.
     */
    feeIfCustomerCancels: z.int().nonnegative().nullable(),
    feeIfAbsent: z.int().nonnegative().nullable(),
    service: z.string(),
    client: z.string().nullable(),
    /** Without an appointment: an e-mail or a phone, until the money is back. */
    contact: z.string().nullable(),
    startsAt: z.iso.datetime({ offset: true }),
  }),
);
export type OnlineMoney = z.infer<typeof onlineMoneySchema>[number];
/** A refund in `review`, handed over in cash or by transfer instead. */
export const refundGivenSchema = z.strictObject({
  id: z.uuid(),
  method: z.enum(["cash", "transfer"]),
});
/** `accountToken` opens the account, once. Without it: just look again. */
export const connectInputSchema = z.strictObject({
  accountToken: z
    .string()
    .regex(/^accttok_[A-Za-z0-9_]{1,200}$/)
    .optional(),
  /** Asks for Stripe's own form, shown inside Higani. */
  form: z.literal(true).optional(),
});
export type ConnectInput = z.infer<typeof connectInputSchema>;
export type ConnectAnswer = {
  /** False: the browser first sends an `accountToken`. */
  opened: boolean;
  ready: boolean;
  /**
   * What the professional still has to give, in Stripe's own names. Empty and
   * not ready: nothing was started, or Stripe is checking.
   */
  needs: { field: string; error: string | null; later: boolean }[];
  /** For Stripe's form, when asked: one session, never stored nor logged. */
  clientSecret?: string;
  /** With clientSecret: the balance is below zero, new payments fill it. */
  owing?: boolean;
};
export type CheckoutDto = z.infer<typeof holdSchema> & { clientSecret: string };
