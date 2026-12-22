import { z } from "zod";

// Mirrors Codex's `src/features/sms/contracts.ts` field for field without
// colliding on file path before `codex/brevo-sms-calendar` is merged.
export const smsSenderSchema = z
  .string()
  .trim()
  .regex(
    /^(?=.*[A-Za-z])[A-Za-z0-9]{1,11}$/,
    "1 à 11 caractères alphanumériques sans espace ni accent, avec au moins une lettre.",
  );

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

export type SmsUsageDto = z.infer<typeof smsUsageSchema>;

export type SmsRemindersStatus = "enabled" | "paused" | "unknown";

export const SMS_PLAN_LABELS: Record<SmsUsageDto["plan"], string> = {
  beta: "Bêta (0 SMS inclus)",
  trial: "Essai gratuit (0 SMS inclus)",
  core: "Core (50 SMS / mois)",
  signature: "Signature (150 SMS / mois)",
};

export function usagePercent(used: number, included: number): number {
  if (included <= 0) return 0;
  return Math.min(100, Math.round((used / included) * 100));
}

export function canCustomizeSender(usage: SmsUsageDto): boolean {
  return usage.plan === "signature" && usage.enabled;
}

/**
 * Normalizes a business name into a suggested GSM-7 alphanumeric sender
 * (1..11 ASCII chars, at least one letter) for quick Signature setup.
 */
export function suggestSmsSender(businessName: string): string {
  const ascii = businessName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "")
    .slice(0, 11);
  if (/^(?=.*[A-Za-z])[A-Za-z0-9]{1,11}$/.test(ascii)) {
    return ascii;
  }
  return "HIGANI";
}

/**
 * Single-segment GSM-7 preview matching `reminderMessage` in
 * `src/features/sms/worker.ts` character-for-character.
 */
export function buildSmsReminderPreview(params: {
  businessName: string;
  sampleDate?: string;
}): string {
  const business = params.businessName
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9 .&'/-]/g, "")
    .trim()
    .slice(0, 40);
  const when = params.sampleDate ?? "15/12/2026 a 14:00";
  return (
    "Rappel : votre rendez-vous" +
    (business ? " chez " + business : "") +
    " est prevu le " +
    when +
    ". Contactez votre etablissement si besoin."
  );
}
