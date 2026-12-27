import { z } from "zod";

export const GIFT_CARD_CODE_RE = /^HIG-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

const optionalTrimmed = (max: number) =>
  z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().trim().max(max).optional(),
  );

export const issueGiftCardSchema = z.object({
  amountCents: z
    .number()
    .int()
    .min(500, "Montant minimum : 5 €.")
    .max(200_000, "Montant maximum : 2 000 €."),
  buyerName: z
    .string()
    .trim()
    .min(1, "Nom de l’acheteur obligatoire.")
    .max(120),
  recipientName: z
    .string()
    .trim()
    .min(1, "Nom du bénéficiaire obligatoire.")
    .max(120),
  recipientEmail: z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() === "" ? undefined : value,
    z
      .string()
      .trim()
      .toLowerCase()
      .max(254)
      .pipe(z.email("Adresse email invalide."))
      .optional(),
  ),
  personalMessage: optionalTrimmed(500),
  validMonths: z.number().int().min(1).max(36).default(12),
  /** The same for a retry: never two cards for one request. */
  requestId: z.uuid(),
});

export type IssueGiftCardInput = z.output<typeof issueGiftCardSchema>;

export const redeemGiftCardSchema = z.object({
  giftCardId: z.uuid(),
  amountCents: z
    .number()
    .int()
    .min(1, "Montant de débit invalide.")
    .max(200_000),
  requestId: z.uuid(),
  appointmentId: z.uuid().optional(),
  note: optionalTrimmed(240),
});

export type RedeemGiftCardInput = z.output<typeof redeemGiftCardSchema>;

export const voidGiftCardSchema = z.object({
  giftCardId: z.uuid(),
});

export const reviewSettingsSchema = z
  .object({
    enabled: z.boolean(),
    googleReviewUrl: z.preprocess(
      (value) =>
        typeof value === "string" && value.trim() === "" ? undefined : value,
      z
        .string()
        .trim()
        .max(500)
        .refine(
          (val) => /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}/i.test(val),
          "Indique une adresse en https valide (ex. https://g.page/r/…).",
        )
        .optional(),
    ),
    delayHours: z.number().int().min(1).max(168).default(24),
    customMessage: optionalTrimmed(600),
  })
  .superRefine((data, ctx) => {
    if (data.enabled && !data.googleReviewUrl) {
      ctx.addIssue({
        code: "custom",
        path: ["googleReviewUrl"],
        message:
          "Ajoute ton lien d’avis Google avant d’activer la relance automatique.",
      });
    }
  });

export type ReviewSettingsInput = z.output<typeof reviewSettingsSchema>;

export type GiftCardDto = {
  id: string;
  code: string;
  initialAmountCents: number;
  remainingAmountCents: number;
  currency: string;
  buyerName: string;
  recipientName: string;
  recipientEmail: string | null;
  personalMessage: string | null;
  status: "active" | "depleted" | "voided";
  expiresAt: string;
  createdAt: string;
};

export type ReviewSettingsDto = {
  enabled: boolean;
  googleReviewUrl: string | null;
  delayHours: number;
  customMessage: string | null;
};
