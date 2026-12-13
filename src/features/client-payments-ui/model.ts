import { z } from "zod";

// Mirrors Codex PR #196 `src/features/client-payments/contracts.ts` without
// colliding on file path before consolidation.
const amountSchema = z.union([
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
    .and(amountSchema),
  z
    .object({
      mode: z.literal("deposit"),
      label: z.enum(["acompte", "arrhes"]),
    })
    .and(amountSchema),
]);

export type PaymentRule = z.infer<typeof paymentRuleSchema>;

export type ServicePaymentOption = {
  id: string;
  name: string;
  priceCents: number;
  durationMinutes: number;
  currency: string;
};

/**
 * Computes the euro-cents amount required or held for a service price.
 * Enforces Stripe's 0.50€ (50 cents) minimum when a payment rule is active.
 */
export function computeRuleAmountCents(
  servicePriceCents: number,
  rule: PaymentRule,
): number {
  if (rule.mode === "none") return 0;
  if (rule.unit === "cents") {
    return Math.min(servicePriceCents, rule.value);
  }
  return Math.round((servicePriceCents * rule.value) / 100);
}

function formatEur(cents: number): string {
  const euros = cents / 100;
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(euros);
}

/**
 * Human-readable French client summary shown before booking confirmation.
 */
export function describePaymentRuleForClient(
  servicePriceCents: number,
  rule: PaymentRule,
): string {
  if (rule.mode === "none") {
    return "Aucun paiement ni carte bancaire demandé à la réservation. Règlement sur place.";
  }

  const amountCents = computeRuleAmountCents(servicePriceCents, rule);
  const formatted = formatEur(amountCents);

  if (rule.mode === "card_hold") {
    const delayPart =
      rule.delayDays === 0
        ? "en cas d’absence"
        : `en cas d’absence ou d’annulation à moins de ${rule.delayDays} jour${rule.delayDays > 1 ? "s" : ""}`;
    return `Empreinte bancaire : 0 € débité aujourd’hui. Des frais de ${formatted} peuvent être prélevés ${delayPart}.`;
  }

  const label = rule.label === "arrhes" ? "Arrhes" : "Acompte";
  const ratioPart = rule.unit === "percent" ? ` (${rule.value} %)` : "";
  return `${label} de ${formatted}${ratioPart} encaissé à la réservation pour verrouiller votre créneau.`;
}
