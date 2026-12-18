import { z } from "zod";

export const receiptSettings = z.object({
  enabled: z.boolean(),
  name: z.string().nullable(),
  address: z.string().nullable(),
  clientName: z.string().optional(),
  siren: z.string().nullish(),
  details: z.string().nullish(),
  vatRateBps: z.number().nullish(),
  vatNumber: z.string().nullish(),
});
export type ReceiptSettings = z.infer<typeof receiptSettings>;
const profile = z.object({
  verified: z.literal(true),
  name: z.string().trim().min(1).max(150),
  address: z.string().trim().min(1).max(240),
});
const issuer = profile
  .extend({
    siren: z.string().regex(/^[0-9]{9}$/),
    vatRateBps: z.union([
      z.literal(0),
      z.literal(210),
      z.literal(550),
      z.literal(1000),
      z.literal(2000),
    ]),
    vatNumber: z.string().nullable(),
    details: z.string().trim().min(1).max(240),
  })
  .refine((v) =>
    v.vatRateBps === 0
      ? v.vatNumber === null
      : !!v.vatNumber &&
        /^FR[A-Z0-9]{2}[0-9]{9}$/.test(v.vatNumber) &&
        v.vatNumber.endsWith(v.siren),
  );
export const receiptChange = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("disable") }),
  z.object({ mode: z.literal("activate"), profile: issuer }),
  z.object({ mode: z.literal("update"), profile: issuer }),
  z.object({ mode: z.literal("buyer"), clientId: z.uuid(), profile }),
]);
