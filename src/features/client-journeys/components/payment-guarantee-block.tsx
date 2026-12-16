"use client";

import {
  computeClientPaymentBreakdown,
  formatEuroCents,
  type PublicPaymentPolicy,
} from "../model";

export type PaymentGuaranteeBlockProps = {
  servicePriceCents: number;
  policy: PublicPaymentPolicy;
  giftCardAppliedCents?: number;
};

/**
 * Public booking block displaying Stripe Connect deposit / arrhes / card-hold
 * conditions aligned with Codex #196. Uses semantic Higani tokens only.
 */
export function PaymentGuaranteeBlock({
  servicePriceCents,
  policy,
  giftCardAppliedCents = 0,
}: PaymentGuaranteeBlockProps) {
  if (policy.mode === "none") return null;

  const breakdown = computeClientPaymentBreakdown(servicePriceCents, policy);
  const netDueNow = Math.max(0, breakdown.dueNowCents - giftCardAppliedCents);

  const badgeLabel =
    policy.mode === "card_hold"
      ? "Empreinte bancaire · 0 € débité"
      : policy.mode === "arrhes"
        ? "Arrhes à la réservation"
        : "Acompte à la réservation";

  const explanation =
    policy.mode === "card_hold"
      ? `Votre carte est simplement enregistrée via Stripe pour garantir le créneau. Aucun prélèvement aujourd’hui : elle ne peut être débitée qu’en cas d’absence ou d’annulation à moins de ${policy.cancelNoticeHours} h.`
      : policy.mode === "arrhes"
        ? `Vous réglez ${formatEuroCents(netDueNow, policy.currency)} aujourd’hui par carte sécurisée Stripe (arrhes, art. L214-1 du Code de la consommation). Annulation sans frais jusqu’à ${policy.cancelNoticeHours} h avant le rendez-vous.`
        : `Vous réglez un acompte de ${formatEuroCents(netDueNow, policy.currency)} aujourd’hui via Stripe. Le solde reste à régler sur place. Annulation sans frais jusqu’à ${policy.cancelNoticeHours} h avant le rendez-vous.`;

  return (
    <section
      aria-label="Garantie et paiement à la réservation"
      className="flex flex-col gap-3 rounded-2xl border border-line bg-paper-raised p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex h-6 items-center rounded-full bg-accent-soft px-2.5 text-[12px] font-semibold text-accent-strong">
          {badgeLabel}
        </span>
        <span className="text-[12.5px] font-medium text-ink-muted">
          Paiement sécurisé Stripe
        </span>
      </div>

      <p className="text-[14px] leading-relaxed text-ink-soft">{explanation}</p>

      <dl className="grid grid-cols-2 gap-3 rounded-xl border border-line bg-paper p-3">
        <div>
          <dt className="text-[12px] text-ink-muted">À régler maintenant</dt>
          <dd className="mt-0.5 text-[16px] font-semibold text-ink">
            {breakdown.isCardHoldOnly
              ? "0 €"
              : formatEuroCents(netDueNow, policy.currency)}
          </dd>
        </div>
        <div>
          <dt className="text-[12px] text-ink-muted">Reste sur place</dt>
          <dd className="mt-0.5 text-[16px] font-semibold text-ink">
            {formatEuroCents(breakdown.remainingOnSiteCents, policy.currency)}
          </dd>
        </div>
      </dl>
    </section>
  );
}
