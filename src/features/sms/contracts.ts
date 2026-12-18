import { z } from "zod";

export const smsSenderSchema = z
  .string()
  .trim()
  .regex(/^(?=.*[A-Za-z])[A-Za-z0-9]{1,11}$/);

export const smsUsageSchema = z.object({
  plan: z.enum(["beta", "trial", "core", "signature"]),
  enabled: z.boolean(),
  periodStart: z.iso.date(),
  periodEnd: z.iso.date(),
  included: z.number().int().nonnegative(),
  includedUsed: z.number().int().nonnegative(),
  bonusRemaining: z.number().int().nonnegative(),
  usedThisPeriod: z.number().int().nonnegative(),
  remaining: z.number().int().nonnegative(),
  sender: smsSenderSchema,
});

export type SmsUsage = z.infer<typeof smsUsageSchema>;

export const reservedReminderSchema = z.object({
  appointmentId: z.uuid(),
  businessId: z.uuid(),
  recipient: z.string().regex(/^\+33[67]\d{8}$/),
  sender: smsSenderSchema,
  businessName: z.string(),
  localStartsAt: z.string().regex(/^\d{2}\/\d{2}\/\d{4} a \d{2}:\d{2}$/),
});

export type ReservedReminder = z.infer<typeof reservedReminderSchema>;
