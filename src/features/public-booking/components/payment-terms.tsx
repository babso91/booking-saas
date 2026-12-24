import type { Ref } from "react";

import { formatPrice } from "@/features/agenda/client/money";

import type { PaymentPolicy, Quote } from "../client/api";
import { usePaymentLook } from "../client/payment-look";
import { depositWords, lateWords } from "../client/payment-terms";
import styles from "./payment-step.module.css";

/**
 * What is asked to book, said in full before she agrees: how much, when,
 * and what happens if she cancels. Never « remboursable »: a deposit does
 * not come back by itself, and a card kept is not a hold on her money.
 */
export function PaymentTerms({
  policy,
  amountCents,
  quote,
  businessName,
  accepted,
  onAccept,
  missing,
  disabled,
  inputRef,
}: {
  policy: PaymentPolicy;
  amountCents: number;
  quote: Pick<Quote, "priceCents" | "currency">;
  businessName: string;
  accepted: boolean;
  onAccept: (accepted: boolean) => void;
  /** She went on without agreeing: said beside the box. */
  missing: boolean;
  disabled: boolean;
  inputRef?: Ref<HTMLInputElement>;
}) {
  const amount = formatPrice(amountCents, quote.currency);
  const left = quote.priceCents - amountCents;
  const deposit = policy.mode === "deposit" ? depositWords[policy.label] : null;
  return (
    <section
      aria-labelledby="booking-payment-terms"
      data-look={usePaymentLook()}
      className={`${styles.terms} flex flex-col overflow-hidden rounded-2xl border border-line-strong bg-paper-raised`}
    >
      <div className="flex flex-col gap-3 px-4 pt-4 pb-4">
        <div className="flex items-baseline justify-between gap-4">
          <h3
            id="booking-payment-terms"
            className="text-[15px] font-semibold text-ink"
          >
            {deposit ? `${deposit.title} à régler` : "Débité aujourd’hui"}
          </h3>
          <p
            className={`${styles.termsSum} font-display text-[30px] leading-none whitespace-nowrap text-ink tabular-nums`}
          >
            {deposit ? amount : formatPrice(0, quote.currency)}
          </p>
        </div>
        {policy.mode === "deposit" ? (
          <ul className="flex flex-col gap-1.5 text-[14px] leading-snug text-ink-soft">
            <li>
              {left > 0
                ? `Il vous restera ${formatPrice(left, quote.currency)} à régler, sur ${formatPrice(quote.priceCents, quote.currency)}${policy.balanceOnline ? " : sur place, ou en ligne depuis votre espace une fois le rendez-vous commencé" : ""}.`
                : "La prestation sera entièrement réglée."}
            </li>
            <li>
              Si le rendez-vous est annulé, cette somme ne vous est pas rendue
              automatiquement : voyez avec {businessName}.
            </li>
          </ul>
        ) : (
          <ul className="flex flex-col gap-1.5 text-[14px] leading-snug text-ink-soft">
            <li>
              Votre carte est enregistrée pour réserver. Aucune somme n’est
              prélevée ni bloquée maintenant.
            </li>
            <li>
              <strong className="font-semibold text-ink">
                {amount} de frais
              </strong>{" "}
              {policy.automatic
                ? "seront prélevés"
                : `pourront être prélevés, si ${businessName} le décide,`}{" "}
              {policy.delayDays > 0
                ? `en cas d’absence, ou si vous annulez ${lateWords(policy.delayDays)} le rendez-vous.`
                : "en cas d’absence."}
            </li>
            <li>Si {businessName} annule, rien n’est prélevé.</li>
          </ul>
        )}
      </div>
      <label className="flex min-h-14 cursor-pointer items-start gap-3 border-t border-line px-4 py-4 text-[15px] leading-snug text-ink">
        <input
          ref={inputRef}
          type="checkbox"
          checked={accepted}
          disabled={disabled}
          onChange={(event) => onAccept(event.target.checked)}
          aria-invalid={missing || undefined}
          aria-describedby={missing ? "booking-consent-missing" : undefined}
          className="mt-px size-5 shrink-0 cursor-pointer accent-[var(--ink)]"
        />
        <span>
          {deposit
            ? `J’accepte de payer ${amount} ${deposit.of} maintenant, à ces conditions.`
            : `J’accepte d’enregistrer ma carte et que ${amount} soient prélevés dans ces cas.`}
        </span>
      </label>
      {missing ? (
        <p
          id="booking-consent-missing"
          role="alert"
          className="px-4 pb-4 pl-12 text-[14px] font-medium text-danger-strong"
        >
          Cochez cette case pour continuer.
        </p>
      ) : null}
    </section>
  );
}

/** Said before she fills anything: her card will be asked at the end. */
export function PaymentHint({
  policy,
  amountCents,
  currency,
}: {
  policy: PaymentPolicy;
  amountCents: number | null;
  currency: string;
}) {
  const amount =
    amountCents === null ? null : formatPrice(amountCents, currency);
  return (
    <p className="mt-5 text-[14px] leading-snug text-ink-soft">
      {policy.mode === "card_hold"
        ? "Votre carte vous sera demandée à la dernière étape. Rien ne sera débité aujourd’hui."
        : policy.label === "total"
          ? `Le prix${amount ? `, ${amount},` : ""} sera à régler à la dernière étape.`
          : policy.label === "arrhes"
            ? `Des arrhes${amount ? ` de ${amount}` : ""} vous seront demandées à la dernière étape.`
            : `Un acompte${amount ? ` de ${amount}` : ""} vous sera demandé à la dernière étape.`}
    </p>
  );
}
