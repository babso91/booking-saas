import { z } from "zod";

import { MAX_QUOTE_SUBTOTAL_CENTS } from "./model";

export const quoteLineSchema = z.object({
  id: z.string().trim().min(1).max(40),
  serviceId: z.string().uuid().optional(),
  label: z.string().trim().min(1).max(120),
  quantity: z.number().int().min(1).max(50),
  unitPriceCents: z.number().int().min(0).max(10_000_000),
  unitDurationMinutes: z.number().int().min(0).max(1440),
  note: z.string().trim().max(200).optional(),
});

export const groupQuoteDraftSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    clientId: z.string().uuid().optional(),
    clientName: z.string().trim().max(80),
    eventDate: z.string().trim().max(40),
    locationNote: z.string().trim().max(160),
    lines: z.array(quoteLineSchema).min(1).max(30),
    discountPercent: z.number().int().min(0).max(90),
    depositMode: z.enum(["none", "deposit", "arrhes"]),
    depositPercent: z.number().int().min(0).max(100),
    validDays: z.number().int().min(1).max(60),
    currency: z
      .string()
      .trim()
      .regex(/^[A-Z]{3}$/),
    notes: z.string().trim().max(500),
  })
  .superRefine((draft, ctx) => {
    const subtotalCents = draft.lines.reduce(
      (sum, line) => sum + line.quantity * line.unitPriceCents,
      0,
    );
    if (subtotalCents > MAX_QUOTE_SUBTOTAL_CENTS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["lines"],
        message: "price_too_high",
      });
    }
    if (draft.depositMode !== "none" && draft.depositPercent < 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["depositPercent"],
        message: "invalid_deposit_percent",
      });
    }
  });

export const createGroupQuoteSchema = z.object({
  requestId: z.string().uuid(),
  draft: groupQuoteDraftSchema,
});

export const revokeGroupQuoteSchema = z.object({
  quoteId: z.string().uuid(),
});

export const opaqueQuoteTokenSchema = z
  .string()
  .trim()
  .regex(/^[0-9a-f]{64}$/);
