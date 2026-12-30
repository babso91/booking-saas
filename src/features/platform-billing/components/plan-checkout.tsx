"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { useClientWords } from "@/features/experience/studio/wording";
import {
  cancelScheduledChangeAction,
  confirmPlanChangeAction,
  quotePlanChangeAction,
} from "@/features/platform-billing/actions";
import {
  cadenceWord,
  euros as formatPrice,
  keepIntent,
  longDate,
  monthsOffered,
  offerFor,
  pageStop,
  type Cadence,
  type Command,
  type Offer,
  type Pending,
  type PlanCode,
  type Quote,
  type Summary,
} from "@/features/platform-billing/model";
import type { ActionResult } from "@/lib/errors";

export type StartPayment = (input: {
  commandId: string;
}) => Promise<ActionResult<{ url: string }>>;

type Step =
  | { name: "choose" }
  | { name: "upsell" }
  | { name: "recap"; plan: PlanCode }
  | { name: "waiting"; pending: Pending }
  | { name: "unavailable"; commandId: string }
  | { name: "scheduled"; at: string; plan: PlanCode };

const ease = [0.22, 1, 0.36, 1] as const;

/**
 * Her plan, chosen and paid (docs/PLATFORM_BILLING_CONTRACT.md). Choosing
 * Core offers Signature once, never ticked for her (an extra payment needs
 * her express choice). The amount comes from the server's quote, never from
 * here; no right moves before Stripe's verified payment.
 */
export function PlanCheckout({
  offers,
  summary,
  paidBefore,
  startPayment,
  interrupted,
  footer,
  askQuote = quotePlanChangeAction,
}: {
  /** The preview answers its own. */
  askQuote?: typeof quotePlanChangeAction;
  offers: Offer[];
  summary: Summary;
  paidBefore: boolean;
  /** Absent until Stripe is connected: the offers are shown, not sold. */
  startPayment?: StartPayment;
  /** Back from Stripe without paying (`?paiement=annule`). */
  interrupted: boolean;
  /** Under the offers or a scheduled change: invoices, payment, stopping. */
  footer?: ReactNode;
}) {
  const calm = useReducedMotion();
  const open = Boolean(startPayment);
  const { clients } = useClientWords();
  const [cadence, setCadence] = useState<Cadence>(summary.cadence);
  const [step, setStep] = useState<Step>(() =>
    summary.pending?.status === "scheduled" && summary.pending.effectiveAt
      ? {
          name: "scheduled",
          at: summary.pending.effectiveAt,
          plan: summary.pending.target.plan,
        }
      : summary.pending
        ? startPayment
          ? { name: "waiting", pending: summary.pending }
          : { name: "unavailable", commandId: summary.pending.commandId }
        : { name: "choose" },
  );
  const revision = summary.revision;
  const [now] = useState(() => Date.now());
  const stop = pageStop(summary, now);
  const trial = summary.trial;
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const operation = useRef<string | null>(null);

  const price = (plan: PlanCode, of: Cadence = cadence) => {
    const offer = offerFor(offers, plan, of);
    return offer ? formatPrice(offer.amountMinor, offer.currency) : "—";
  };
  const offered = monthsOffered(offers, "core");
  const current = (plan: PlanCode) =>
    paidBefore && summary.plan === plan && summary.cadence === cadence;

  // The quote of the plan she is about to pay, asked again if it expired.
  const recapPlan = step.name === "recap" ? step.plan : null;
  useEffect(() => {
    if (!recapPlan) return;
    let live = true;
    askQuote({
      targetPlan: recapPlan,
      targetCadence: cadence,
      expectedSubscriptionRevision: revision,
    }).then((result) => {
      if (!live) return;
      if (result.ok) {
        operation.current = crypto.randomUUID();
        setQuote(result.data as unknown as Quote);
      } else setError(result.error.message);
    });
    return () => {
      live = false;
      setQuote(null);
      setError(null);
    };
  }, [recapPlan, cadence, revision, askQuote]);

  async function pay(commandId: string, plan: PlanCode, amountMinor: number) {
    if (!startPayment) {
      setBusy(false);
      setStep({ name: "unavailable", commandId });
      return;
    }
    const result = await startPayment({ commandId });
    if (result.ok) {
      keepIntent({
        commandId,
        plan,
        cadence,
        amountMinor,
        currency: quote?.currency ?? "EUR",
      });
      window.location.assign(result.data.url);
      return;
    }
    if (result.error.code === "billing_unavailable")
      setStep({ name: "unavailable", commandId });
    else setError(result.error.message);
    setBusy(false);
  }

  async function confirm() {
    if (!quote || busy) return;
    setBusy(true);
    setError(null);
    const result = await confirmPlanChangeAction({
      quoteId: quote.quoteId,
      expectedRevision: quote.revision,
      operationId: operation.current,
    });
    if (!result.ok) {
      setBusy(false);
      if (
        result.error.code === "quote_expired" ||
        result.error.code === "billing_state_changed"
      ) {
        // Asked again from the start: her state moved (another tab?).
        window.location.reload();
        return;
      }
      setError(result.error.message);
      return;
    }
    const command = result.data as unknown as Command;
    if (
      command.status === "scheduled" &&
      quote.effective.mode === "end_of_period"
    ) {
      setBusy(false);
      setStep({
        name: "scheduled",
        at: quote.effective.at,
        plan: quote.target.plan,
      });
      return;
    }
    await pay(command.commandId, quote.target.plan, quote.dueNowMinor);
  }

  async function cancel(commandId: string) {
    setBusy(true);
    const result = await cancelScheduledChangeAction({
      commandId,
      operationId: crypto.randomUUID(),
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    window.location.replace("/app/abonnement");
  }

  const enter = calm
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : {
        initial: { opacity: 0, y: 14 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -8 },
      };

  return (
    <div className="mx-auto flex w-full max-w-[440px] flex-col">
      <AnimatePresence mode="wait" initial={false}>
        {step.name === "choose" ? (
          <motion.section
            key="choose"
            {...enter}
            transition={{ duration: 0.32, ease }}
            aria-labelledby="choose-title"
          >
            <h1
              id="choose-title"
              className="text-[30px] leading-[1.05] font-semibold tracking-[-0.02em] text-[#141414]"
            >
              {!open
                ? "Les deux formules"
                : stop?.urgency === "closed"
                  ? "Rouvre ta page"
                  : stop?.daysLeft
                    ? "Continue avec Higani"
                    : paidBefore
                      ? "Change d’offre"
                      : "Choisis ton offre"}
            </h1>
            <p className="mt-2 text-[15px] text-black/60">
              {!open
                ? "Les abonnements ouvrent bientôt. Tu n’as rien à choisir ni à payer pour l’instant : tu peux déjà comparer."
                : stop?.urgency === "closed"
                  ? "Choisis ta formule : tes réservations reprennent dès que ton paiement est confirmé. Rien n’a été supprimé."
                  : stop?.daysLeft && trial?.endsAt
                    ? trial.chargesImmediately
                      ? `Ton essai se termine le ${longDate(trial.endsAt)}. Si tu choisis maintenant, tu paies aujourd’hui et ta période commence tout de suite.`
                      : `${stop.title}. Si tu choisis maintenant, rien n’est prélevé avant le ${longDate(trial.endsAt)}.`
                    : trial?.state === "not_started" && !paidBefore
                      ? "Rien ne presse : tes 14 jours offerts n’ont pas encore commencé."
                      : "Tu peux changer quand tu veux. Tes réglages restent gardés."}
            </p>

            <CadenceSwitch
              value={cadence}
              onChange={setCadence}
              offered={offered}
            />

            <ul className="mt-5 flex flex-col gap-3">
              <li>
                <PlanCard
                  name="Core"
                  price={price("core")}
                  per={cadenceWord[cadence]}
                  current={current("core")}
                  open={open}
                  lines={[
                    "Ton site dans l’univers de ton choix",
                    "Tes photos, ton nom, tes couleurs",
                    `La réservation en ligne pour tes ${clients}`,
                  ]}
                  onChoose={() => setStep({ name: "upsell" })}
                />
              </li>
              <li>
                <PlanCard
                  dark
                  name="Signature"
                  price={price("signature")}
                  per={cadenceWord[cadence]}
                  current={current("signature")}
                  open={open}
                  lines={signatureLines}
                  lead="Tout Core, et ton propre studio :"
                  onChoose={() => setStep({ name: "recap", plan: "signature" })}
                />
              </li>
            </ul>
            <p className="mt-4 text-center text-[12.5px] text-black/45">
              Prix TTC · Résiliable quand tu veux
            </p>
            {footer}
          </motion.section>
        ) : step.name === "upsell" ? (
          <motion.section
            key="upsell"
            {...enter}
            transition={{ duration: 0.32, ease }}
            aria-labelledby="upsell-title"
          >
            <BackButton onClick={() => setStep({ name: "choose" })} />
            <p className="text-[13px] font-semibold tracking-[0.08em] text-black/45 uppercase">
              Tu as choisi Core
            </p>
            <h1
              id="upsell-title"
              className="mt-1.5 text-[28px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#141414]"
            >
              Et si ton site te ressemblait jusqu’au bout ?
            </h1>
            <div className="mt-5 overflow-hidden rounded-[26px] bg-[#141414] p-5 text-white">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-[20px] font-semibold">Signature</span>
                <span className="text-[14px] text-white/70">
                  {upgradeGap(offers, cadence)} de plus par{" "}
                  {cadenceWord[cadence]}
                </span>
              </div>
              <ul className="mt-4 flex flex-col gap-2.5">
                {signatureLines.map((line, index) => (
                  <motion.li
                    key={line}
                    initial={calm ? false : { opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{
                      delay: 0.12 + index * 0.06,
                      duration: 0.3,
                      ease,
                    }}
                    className="flex items-start gap-2.5 text-[15px] leading-snug text-white/90"
                  >
                    <Mark className="mt-[3px] text-[var(--accent)]" />
                    {line}
                  </motion.li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => setStep({ name: "recap", plan: "signature" })}
                className="mt-5 flex h-12 w-full items-center justify-center rounded-full bg-white text-[15px] font-semibold text-[#141414] transition-transform active:scale-[0.98]"
              >
                Prendre Signature · {price("signature")}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setStep({ name: "recap", plan: "core" })}
              className="mt-3 flex h-12 w-full items-center justify-center rounded-full border border-black/15 text-[15px] font-semibold text-[#141414] transition-transform active:scale-[0.98]"
            >
              Continuer avec Core · {price("core")}
            </button>
          </motion.section>
        ) : step.name === "recap" ? (
          <motion.section
            key="recap"
            {...enter}
            transition={{ duration: 0.32, ease }}
            aria-labelledby="recap-title"
            aria-busy={!quote && !error}
          >
            <BackButton onClick={() => setStep({ name: "choose" })} />
            <h1
              id="recap-title"
              className="text-[28px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#141414]"
            >
              {step.plan === "signature" ? "Signature" : "Core"}, par{" "}
              {cadenceWord[cadence]}
            </h1>
            <dl className="mt-5 divide-y divide-black/10 rounded-[22px] bg-white px-5 shadow-[0_1px_0_rgba(0,0,0,0.04)] ring-1 ring-black/[0.06]">
              <Row
                term="À payer aujourd’hui"
                value={
                  quote ? formatPrice(quote.dueNowMinor, quote.currency) : null
                }
                strong
              />
              <Row
                term="Puis"
                note={
                  quote?.nextCharge.at
                    ? `à partir du ${longDate(quote.nextCharge.at)}`
                    : undefined
                }
                value={
                  quote
                    ? `${formatPrice(quote.nextCharge.amountMinor, quote.currency)} / ${cadenceWord[cadence]}`
                    : null
                }
              />
            </dl>
            {quote?.effective.mode === "end_of_period" ? (
              <p className="mt-3 text-[14px] text-black/60">
                Rien à payer maintenant : ton offre change le{" "}
                {longDate(quote.effective.at)}, à la fin de ta période.
              </p>
            ) : null}
            {quote?.effective.mode === "after_verified_payment" &&
            trial?.state !== "not_started" &&
            trial?.state !== "ended" &&
            trial ? (
              <p className="mt-3 text-[14px] leading-relaxed text-black/60">
                {quote.dueNowMinor > 0
                  ? "Ton essai se termine bientôt : tu paies aujourd’hui, et ta période commence tout de suite."
                  : "Tu donnes ta carte maintenant. Rien n’est prélevé avant la fin de tes jours offerts, et tu peux arrêter avant."}
              </p>
            ) : null}
            <button
              type="button"
              disabled={!quote || busy}
              onClick={confirm}
              className="mt-6 flex h-[52px] w-full items-center justify-center rounded-full bg-[#141414] text-[16px] font-semibold text-white transition-[transform,opacity] active:scale-[0.98] disabled:opacity-40"
            >
              {busy
                ? "Un instant…"
                : !quote
                  ? "Calcul du montant…"
                  : quote.dueNowMinor > 0
                    ? `Payer ${formatPrice(quote.dueNowMinor, quote.currency)}`
                    : quote.effective.mode === "after_verified_payment"
                      ? "Enregistrer ma carte"
                      : "Confirmer le changement"}
            </button>
            <p className="mt-3 text-center text-[12.5px] text-black/45">
              Prix TTC · Paiement sécurisé par Stripe · Résiliable quand tu veux
            </p>
          </motion.section>
        ) : step.name === "waiting" ? (
          <motion.section
            key="waiting"
            {...enter}
            transition={{ duration: 0.32, ease }}
          >
            <h1 className="text-[26px] leading-[1.1] font-semibold tracking-[-0.02em] text-[#141414]">
              {interrupted ? "Paiement interrompu" : "Un paiement t’attend"}
            </h1>
            <p className="mt-2 text-[15px] text-black/60">
              {step.pending.target.plan === "signature" ? "Signature" : "Core"},
              par {cadenceWord[step.pending.target.cadence]}. Rien n’a été
              prélevé.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void pay(step.pending.commandId, step.pending.target.plan, 0);
              }}
              className="mt-6 flex h-[52px] w-full items-center justify-center rounded-full bg-[#141414] text-[16px] font-semibold text-white active:scale-[0.98] disabled:opacity-40"
            >
              Reprendre le paiement
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => cancel(step.pending.commandId)}
              className="mt-3 flex h-12 w-full items-center justify-center rounded-full text-[15px] font-semibold text-black/70 disabled:opacity-40"
            >
              Annuler et choisir une autre offre
            </button>
          </motion.section>
        ) : step.name === "unavailable" ? (
          <motion.section
            key="unavailable"
            {...enter}
            transition={{ duration: 0.32, ease }}
          >
            <h1 className="text-[26px] leading-[1.1] font-semibold tracking-[-0.02em] text-[#141414]">
              Le paiement en ligne n’est pas encore ouvert
            </h1>
            <p className="mt-2 text-[15px] text-black/60">
              Rien n’a été prélevé et ton offre ne change pas. Tu peux annuler
              cette demande ; sinon, elle s’efface seule dans l’heure.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => cancel(step.commandId)}
              className="mt-6 flex h-[52px] w-full items-center justify-center rounded-full bg-[#141414] text-[16px] font-semibold text-white active:scale-[0.98] disabled:opacity-40"
            >
              Annuler la demande
            </button>
          </motion.section>
        ) : (
          <motion.section
            key="scheduled"
            {...enter}
            transition={{ duration: 0.32, ease }}
          >
            <h1 className="text-[26px] leading-[1.1] font-semibold tracking-[-0.02em] text-[#141414]">
              Tu passes en {step.plan === "signature" ? "Signature" : "Core"} le{" "}
              {longDate(step.at)}
            </h1>
            <p className="mt-2 text-[15px] text-black/60">
              D’ici là, rien ne change : tu gardes ton offre actuelle jusqu’au
              bout de ce que tu as payé.
            </p>
            {summary.pending?.commandId ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => cancel(summary.pending!.commandId)}
                className="mt-6 flex h-12 w-full items-center justify-center rounded-full border border-black/15 text-[15px] font-semibold text-[#141414] active:scale-[0.98] disabled:opacity-40"
              >
                Garder mon offre actuelle
              </button>
            ) : (
              <Link
                href="/app"
                className="mt-6 flex h-12 w-full items-center justify-center rounded-full bg-[#141414] text-[15px] font-semibold text-white active:scale-[0.98]"
              >
                Retour au tableau de bord
              </Link>
            )}
            {footer}
          </motion.section>
        )}
      </AnimatePresence>
      <p
        role="alert"
        className="mt-4 min-h-5 text-center text-[14px] text-[#B3261E]"
      >
        {error}
      </p>
    </div>
  );
}

/** Signature with nothing to pay (model.signatureGiven): no price, no choice. */
export function GivenSignature() {
  return (
    <section
      aria-labelledby="given-title"
      className="mx-auto w-full max-w-[440px] rounded-[26px] bg-[#141414] p-6 text-white"
    >
      <h1
        id="given-title"
        className="text-[30px] leading-[1.05] font-semibold tracking-[-0.02em]"
      >
        Signature, gratuit pour toi
      </h1>
      <p className="mt-3 text-[15px] text-white/70">
        Tout Core, et ton propre studio :
      </p>
      <ul className="mt-4 flex flex-col gap-2.5">
        {signatureLines.map((line) => (
          <li
            key={line}
            className="flex items-start gap-2.5 text-[15px] leading-snug text-white/90"
          >
            <Mark className="mt-[3px] text-[var(--accent)]" />
            {line}
          </li>
        ))}
      </ul>
    </section>
  );
}

const signatureLines = [
  "Compose tes scènes et leur ordre",
  "Choisis tes typographies et tes formes",
  "Anime tes transitions",
  "Ta palette entière, sans limite",
];

function upgradeGap(offers: Offer[], cadence: Cadence) {
  const core = offerFor(offers, "core", cadence);
  const signature = offerFor(offers, "signature", cadence);
  return core && signature
    ? formatPrice(signature.amountMinor - core.amountMinor, signature.currency)
    : "—";
}

function CadenceSwitch({
  value,
  onChange,
  offered,
}: {
  value: Cadence;
  onChange: (cadence: Cadence) => void;
  offered: number;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Rythme de paiement"
      className="mt-6 grid grid-cols-2 rounded-full bg-black/[0.06] p-1"
    >
      {(["monthly", "yearly"] as const).map((cadence) => (
        <button
          key={cadence}
          type="button"
          role="radio"
          aria-checked={value === cadence}
          onClick={() => onChange(cadence)}
          className="relative flex h-10 items-center justify-center gap-1.5 rounded-full text-[14px] font-semibold text-[#141414]"
        >
          {value === cadence ? (
            <motion.span
              layoutId="cadence"
              transition={{ type: "spring", duration: 0.35, bounce: 0.15 }}
              className="absolute inset-0 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.12)]"
            />
          ) : null}
          <span className="relative">
            {cadence === "monthly" ? "Mensuel" : "Annuel"}
          </span>
          {cadence === "yearly" && offered > 0 ? (
            <span className="relative rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--accent-contrast,#141414)]">
              {offered} mois offerts
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

function PlanCard({
  name,
  price,
  per,
  lines,
  lead,
  dark = false,
  current,
  open,
  onChoose,
}: {
  name: string;
  price: string;
  per: string;
  lines: string[];
  lead?: string;
  dark?: boolean;
  current: boolean;
  open: boolean;
  onChoose: () => void;
}) {
  return (
    <button
      type="button"
      disabled={current || !open}
      onClick={onChoose}
      className={`group flex w-full flex-col rounded-[26px] p-5 text-left transition-transform active:scale-[0.985] disabled:active:scale-100 ${
        dark
          ? "bg-[#141414] text-white"
          : "bg-white text-[#141414] ring-1 ring-black/[0.08]"
      }`}
    >
      <span className="flex w-full items-baseline justify-between gap-3">
        <span className="text-[21px] font-semibold tracking-[-0.01em]">
          {name}
        </span>
        <span className="text-[21px] font-semibold tabular-nums">
          {price}
          <span
            className={`text-[14px] font-medium ${dark ? "text-white/60" : "text-black/50"}`}
          >
            {" "}
            / {per}
          </span>
        </span>
      </span>
      {lead ? (
        <span
          className={`mt-3 text-[14px] ${dark ? "text-white/60" : "text-black/55"}`}
        >
          {lead}
        </span>
      ) : null}
      <span className="mt-3 flex flex-col gap-2">
        {lines.map((line) => (
          <span
            key={line}
            className={`flex items-start gap-2.5 text-[15px] leading-snug ${dark ? "text-white/90" : "text-black/75"}`}
          >
            <Mark
              className={`mt-[3px] ${dark ? "text-[var(--accent)]" : "text-[#141414]"}`}
            />
            {line}
          </span>
        ))}
      </span>
      <span
        className={`mt-5 flex h-11 w-full items-center justify-center rounded-full text-[15px] font-semibold ${
          current || !open
            ? dark
              ? "bg-white/10 text-white/70"
              : "bg-black/[0.05] text-black/55"
            : dark
              ? "bg-white text-[#141414]"
              : "bg-[#141414] text-white"
        }`}
      >
        {current ? "Ton offre actuelle" : open ? `Choisir ${name}` : "Bientôt"}
      </span>
    </button>
  );
}

function Row({
  term,
  note,
  value,
  strong = false,
}: {
  term: string;
  note?: string;
  value: string | null;
  strong?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-4">
      <dt className="text-[15px] text-black/65">
        {term}
        {note ? (
          <span className="block text-[13px] text-black/45">{note}</span>
        ) : null}
      </dt>
      <dd
        className={`whitespace-nowrap tabular-nums ${strong ? "text-[20px] font-semibold text-[#141414]" : "text-[15px] text-black/80"}`}
      >
        {value ?? (
          <span className="inline-block h-4 w-16 animate-pulse rounded bg-black/10" />
        )}
      </dd>
    </div>
  );
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-ml-2 mb-4 flex h-10 items-center gap-1.5 rounded-full px-2 text-[14px] font-semibold text-black/60"
    >
      <span aria-hidden="true">←</span> Les offres
    </button>
  );
}

function Mark({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className={`size-4 shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3.5 8.5l3 3 6-7" />
    </svg>
  );
}
