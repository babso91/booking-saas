"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { getBillingSummaryAction } from "@/features/platform-billing/actions";
import {
  barcode,
  cadenceWord,
  dropIntent,
  euros as formatPrice,
  longDate,
  offerFor,
  intentSnapshot,
  parseIntent,
  paymentOutcome,
  type Offer,
  type Summary,
} from "@/features/platform-billing/model";
import type { ActionResult } from "@/lib/errors";

export type PaymentCard = { brand: string; last4: string } | null;
export type ReadCard = () => Promise<ActionResult<PaymentCard>>;

type Stage = "confirming" | "printing" | "done" | "failed" | "slow";

const POLL_MS = 1500;
const GIVE_UP_MS = 45_000;
const ease = [0.22, 1, 0.36, 1] as const;

/**
 * Back from Stripe (`?paiement=ok`). Her rights move only when Stripe's
 * signed event arrives, so this waits for it, reading her summary. While it
 * waits, her receipt is being prepared; once paid, it prints; then we say
 * what she got, what comes next, and give her one first move.
 */
export function PaymentReturn({
  initial,
  offers,
  readCard,
}: {
  initial: Summary;
  offers: Offer[];
  readCard?: ReadCard;
}) {
  const calm = useReducedMotion();
  const [summary, setSummary] = useState(initial);
  // What she paid for, kept before leaving for Stripe (this tab only).
  const raw = useSyncExternalStore(noop, intentSnapshot, () => null);
  const intent = useMemo(() => parseIntent(raw), [raw]);
  const target = intent ?? initial.pending?.target ?? null;
  const [polled, setStage] = useState<Stage>(() =>
    stageOf(paymentOutcome(initial, initial.pending?.target ?? null)),
  );
  // Read once her intent is known: a change already settled may have failed.
  const stage: Stage =
    polled === "printing" && paymentOutcome(summary, target) === "failed"
      ? "failed"
      : polled;
  const [card, setCard] = useState<PaymentCard>(null);
  const [at] = useState(() => new Date());

  // Her summary, read again until Stripe's event moved her plan.
  useEffect(() => {
    if (stage !== "confirming") return;
    const started = Date.now();
    const timer = window.setInterval(async () => {
      if (Date.now() - started > GIVE_UP_MS) {
        setStage("slow");
        return;
      }
      const result = await getBillingSummaryAction();
      if (!result.ok) return;
      const next = result.data as unknown as Summary;
      setSummary(next);
      const outcome = paymentOutcome(next, target);
      if (outcome !== "waiting") setStage(stageOf(outcome));
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [stage, target]);

  useEffect(() => {
    if (stage !== "printing") return;
    dropIntent();
    readCard?.().then((result) => result.ok && setCard(result.data));
    const timer = window.setTimeout(() => setStage("done"), calm ? 200 : 2300);
    return () => window.clearTimeout(timer);
  }, [stage, calm, readCard]);

  const plan = target?.plan ?? summary.plan;
  const cadence = target?.cadence ?? summary.cadence;
  const offer = offerFor(offers, plan, cadence);
  const currency = intent?.currency ?? offer?.currency ?? "EUR";
  // Her card given during the free days: nothing is charged yet.
  const free =
    summary.trial?.state === "secured" ||
    (summary.trial?.state === "running" && !summary.trial.chargesImmediately);
  const paid = free ? 0 : intent?.amountMinor || offer?.amountMinor || 0;
  const name = plan === "signature" ? "Signature" : "Core";
  const status = {
    confirming: free
      ? "Enregistrement de ta carte…"
      : "Confirmation de ton paiement…",
    printing: "Impression de ton reçu",
    done: "C’est confirmé",
    failed: "Le paiement n’a pas abouti",
    slow: "Confirmation en cours",
  }[stage];

  return (
    <div className="mx-auto flex w-full max-w-[400px] flex-col items-stretch">
      <div className="relative z-10 rounded-[24px] bg-[#1A1A1A] p-2 shadow-[0_18px_40px_-18px_rgba(0,0,0,0.55)]">
        <div className="flex items-center justify-between px-3 pt-2 pb-3">
          <span className="text-[13px] font-semibold tracking-[0.18em] text-white/55 uppercase">
            Higani
          </span>
          <span className="rounded-full bg-white/10 px-2.5 py-1 text-[12px] font-medium text-white/70">
            {cadence === "yearly" ? "Annuel" : "Mensuel"}
          </span>
        </div>
        <div className="rounded-[18px] bg-[#242424] px-4 py-3.5">
          <div className="flex items-baseline justify-between gap-3 text-white">
            <span className="text-[16px] font-semibold">Offre {name}</span>
            <span className="text-[16px] font-semibold tabular-nums">
              {formatPrice(paid, currency)}
            </span>
          </div>
          <p
            role="status"
            className="mt-2 flex items-center gap-2 text-[13.5px] text-white/65"
          >
            <StatusIcon stage={stage} />
            {status}
          </p>
        </div>
        {/* The slot the paper comes out of. */}
        <div className="mx-3 mt-2 h-2.5 rounded-full bg-black shadow-[inset_0_2px_3px_rgba(0,0,0,0.9)]" />
      </div>

      <div className="relative -mt-3 overflow-hidden px-5">
        <AnimatePresence>
          {stage === "printing" || stage === "done" ? (
            <motion.div
              initial={calm ? { opacity: 0 } : { y: "-100%" }}
              animate={calm ? { opacity: 1 } : { y: "0%" }}
              transition={
                calm
                  ? { duration: 0.2 }
                  : {
                      duration: 2,
                      ease: (t: number) => Math.round(t * 14) / 14,
                    }
              }
            >
              <Receipt
                name={name}
                cadence={cadenceWord[cadence]}
                amount={formatPrice(paid, currency)}
                at={at}
                card={card}
                order={intent?.commandId ?? initial.pending?.commandId ?? null}
              />
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {stage === "done" ? (
          <motion.section
            initial={calm ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease }}
            className="mt-7 text-center"
            aria-labelledby="done-title"
          >
            <h1
              id="done-title"
              className="text-[30px] leading-[1.05] font-semibold tracking-[-0.02em] text-[#141414]"
            >
              Tu es en {name}
            </h1>
            <p className="mx-auto mt-2.5 max-w-[32ch] text-[15px] leading-relaxed text-black/60">
              {summary.renewsAt
                ? `${free ? "Rien n’est prélevé aujourd’hui. Premier" : "Prochain"} prélèvement de ${formatPrice(offer?.amountMinor ?? paid, currency)} le ${longDate(summary.renewsAt)}.`
                : "Ton offre est active dès maintenant."}{" "}
              Résiliable quand tu veux.
            </p>
            <Link
              href="/app/today"
              className="mt-6 flex h-[52px] w-full items-center justify-center rounded-full bg-[#141414] text-[16px] font-semibold text-white transition-transform active:scale-[0.98]"
            >
              Découvrir ton espace
            </Link>
            <Link
              href="/app/settings/appearance"
              className="mt-2 flex h-12 w-full items-center justify-center text-[15px] font-semibold text-black/60"
            >
              Personnaliser ton tableau de bord
            </Link>
          </motion.section>
        ) : stage === "failed" ? (
          <motion.section
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="mt-7 text-center"
          >
            <p className="text-[15px] text-black/65">
              Rien n’a été prélevé et ton offre ne change pas.
            </p>
            <Link
              href="/app/abonnement"
              className="mt-5 flex h-[52px] w-full items-center justify-center rounded-full bg-[#141414] text-[16px] font-semibold text-white active:scale-[0.98]"
            >
              Réessayer
            </Link>
          </motion.section>
        ) : stage === "slow" ? (
          <motion.section
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="mt-7 text-center"
          >
            <p className="mx-auto max-w-[34ch] text-[15px] leading-relaxed text-black/65">
              Ton paiement est bien parti ; sa confirmation prend un peu plus de
              temps que prévu. Ton offre changera toute seule, tu peux fermer
              cette page.
            </p>
            <Link
              href="/app"
              className="mt-5 flex h-12 w-full items-center justify-center rounded-full border border-black/15 text-[15px] font-semibold text-[#141414]"
            >
              Retour au tableau de bord
            </Link>
          </motion.section>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

const noop = () => () => {};

function stageOf(outcome: "waiting" | "paid" | "failed"): Stage {
  return outcome === "waiting"
    ? "confirming"
    : outcome === "paid"
      ? "printing"
      : "failed";
}

function Receipt({
  name,
  cadence,
  amount,
  at,
  card,
  order,
}: {
  name: string;
  cadence: string;
  amount: string;
  at: Date;
  card: PaymentCard;
  order: string | null;
}) {
  const seed = order ?? `${name}${cadence}`;
  const when = new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(at);
  return (
    <div
      className="bg-white px-5 pt-6 pb-7 font-mono text-[11.5px] leading-[1.6] text-black/80 shadow-[0_10px_24px_-14px_rgba(0,0,0,0.35)]"
      style={{
        // Torn edge at the bottom of the paper.
        mask: "linear-gradient(#000 0 0) top / 100% calc(100% - 6px) no-repeat, radial-gradient(circle at 5px 0, #000 4.5px, transparent 5px) bottom / 10px 6px repeat-x",
        WebkitMask:
          "linear-gradient(#000 0 0) top / 100% calc(100% - 6px) no-repeat, radial-gradient(circle at 5px 0, #000 4.5px, transparent 5px) bottom / 10px 6px repeat-x",
      }}
    >
      <p className="text-center text-[13px] font-bold tracking-[0.32em]">
        HIGANI
      </p>
      <Rule />
      <Line left={`OFFRE ${name.toUpperCase()}`} right={amount} />
      <p className="text-black/50">Abonnement, par {cadence}</p>
      <Rule />
      <Line left="TOTAL PAYÉ" right={amount} bold />
      <Rule />
      <Line left="Date" right={when} />
      {card ? (
        <Line
          left="Carte"
          right={`${card.brand.toUpperCase()} •••• ${card.last4}`}
        />
      ) : null}
      {order ? (
        <Line left="Commande" right={order.slice(0, 8).toUpperCase()} />
      ) : null}
      <div
        aria-hidden="true"
        className="mt-4 flex h-9 items-stretch justify-center gap-[2px]"
      >
        {barcode(seed).map((width, index) => (
          <span
            key={index}
            className={index % 2 ? "bg-transparent" : "bg-black/85"}
            style={{ width }}
          />
        ))}
      </div>
      <p className="mt-3 text-center text-black/55">Merci, et bienvenue.</p>
    </div>
  );
}

function Line({
  left,
  right,
  bold = false,
}: {
  left: string;
  right: string;
  bold?: boolean;
}) {
  return (
    <p
      className={`flex justify-between gap-3 ${bold ? "text-[13px] font-bold text-black" : ""}`}
    >
      <span>{left}</span>
      <span className="tabular-nums">{right}</span>
    </p>
  );
}

function Rule() {
  return (
    <hr className="my-2.5 border-0 border-t border-dashed border-black/25" />
  );
}

function StatusIcon({ stage }: { stage: Stage }) {
  if (stage === "done")
    return (
      <span className="grid size-4 place-items-center rounded-full bg-[#2FBF71]">
        <svg
          viewBox="0 0 16 16"
          className="size-2.5"
          fill="none"
          stroke="#fff"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3.5 8.5l3 3 6-7" />
        </svg>
      </span>
    );
  if (stage === "failed")
    return (
      <span aria-hidden="true" className="size-2 rounded-full bg-[#E5484D]" />
    );
  return (
    <span
      aria-hidden="true"
      className="size-3.5 animate-spin rounded-full border-2 border-white/25 border-t-white/80"
    />
  );
}
