"use client";

import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";

import { Button } from "@/components/ui/button";
import { LockIcon } from "@/components/ui/icons";
import { Notice } from "@/components/ui/notice";
import { Spinner } from "@/components/ui/spinner";
import { formatPrice } from "@/features/agenda/client/money";

import { dayLabel, wallDate, wallTime } from "../client/business-time";
import { openCardFields, type CardFields } from "../client/card-fields";
import { depositWords, minutesLeft } from "../client/payment-terms";
import type { BookingFlow } from "../client/use-booking-flow";
import { isAwaited } from "../client/use-payment";
import { linkAction, StepHeading, whatsLeft } from "./booking-parts";
import styles from "./payment-step.module.css";

/** Last step when a payment or a card is asked: her card, then the answer. */
export function PaymentStep({
  flow,
  headingRef,
}: {
  flow: BookingFlow;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  const { payment, business } = flow;
  const { phase, held, live } = payment;
  if (!held) return null;
  const { policy, quote } = held;
  const amount = formatPrice(held.amountCents, quote.currency);
  const deposit = policy.mode === "deposit" ? depositWords[policy.label] : null;
  const asking = phase === "card" || phase === "paying";
  const title = asking
    ? deposit
      ? `Payer ${deposit.the}`
      : "Enregistrer votre carte"
    : isAwaited(phase) || phase === "opening" || phase === "none"
      ? "Presque fini"
      : "Rien n’a été réservé";

  return (
    <section
      aria-labelledby="booking-payment"
      // The same height while her bank answers: a sheet does not shrink.
      className="flex min-h-[62svh] flex-col gap-5"
    >
      <div id="booking-payment">
        <StepHeading
          step={asking ? flow.stepNumber("payment") : undefined}
          total={flow.stepCount}
          left={whatsLeft([])}
          headingRef={headingRef}
        >
          {title}
        </StepHeading>
      </div>

      <Ticket flow={flow} />

      {asking && live && flow.cardKey ? (
        <CardForm
          key={live.checkoutId}
          flow={flow}
          cardKey={flow.cardKey}
          label={deposit ? `Payer ${amount}` : "Enregistrer ma carte"}
        />
      ) : isAwaited(phase) || phase === "opening" || phase === "none" ? (
        <Awaiting flow={flow} />
      ) : (
        <Ended flow={flow} />
      )}

      {asking && held.sent === "no" ? (
        <button
          type="button"
          className={`${linkAction} self-start`}
          disabled={phase === "paying"}
          onClick={() =>
            flow.slot
              ? flow.actions.goTo("review")
              : flow.actions.chooseSlotAgain()
          }
        >
          {flow.slot ? "Revenir à la vérification" : "Changer de créneau"}
        </button>
      ) : null}
      {phase === "card" && held.sent === "no" ? (
        <p className="text-[13px] leading-snug text-ink-soft">
          Une question avant de {deposit ? "payer" : "continuer"} ? Contactez{" "}
          {business.name}.
        </p>
      ) : null}
    </section>
  );
}

/** What she is about to book, and how long it is kept for her. */
function Ticket({ flow }: { flow: BookingFlow }) {
  const { held, phase } = flow.payment;
  const [now, setNow] = useState(() => Date.now());
  const counting = (phase === "card" || phase === "paying") && !!held;
  useEffect(() => {
    if (!counting) return;
    const timer = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(timer);
  }, [counting]);
  if (!held) return null;
  const { quote, localStartsAt, policy, amountCents, until } = held;
  const minutes = minutesLeft(until, now);
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-paper-raised">
      <div className="flex items-end justify-between gap-4 px-4 py-4">
        <p className="flex min-w-0 flex-col gap-1">
          <span className="text-[16px] font-semibold wrap-anywhere text-ink">
            {quote.serviceName}
          </span>
          <span className="text-[14.5px] text-ink-soft first-letter:uppercase">
            {dayLabel(wallDate(localStartsAt))}{" "}
            <span className="whitespace-nowrap">
              à {wallTime(localStartsAt)}
            </span>
          </span>
        </p>
        <p className="flex shrink-0 flex-col items-end gap-1 text-right">
          <span className="font-display text-[30px] leading-none text-ink tabular-nums">
            {formatPrice(
              policy.mode === "deposit" ? amountCents : 0,
              quote.currency,
            )}
          </span>
          <span className="text-[12.5px] text-ink-soft">
            {policy.mode === "deposit"
              ? policy.label === "arrhes"
                ? "d’arrhes"
                : "d’acompte"
              : "aujourd’hui"}
          </span>
        </p>
      </div>
      {counting ? (
        <div className="border-t border-line">
          {/* Its line runs out as the time does, without a ticking number. */}
          <span aria-hidden="true" className="block h-[3px] bg-sand">
            <span
              key={until}
              className={styles.left}
              ref={(node) => {
                // The whole hold is ten minutes: the line starts where it is.
                const left = Math.max(0, until - Date.now());
                node?.style.setProperty("--left", `${left}ms`);
                node?.style.setProperty("--from", `${left / 600_000}`);
              }}
            />
          </span>
          <p className="px-4 py-2.5 text-[13.5px] text-ink-soft">
            Créneau gardé pour vous encore{" "}
            <span className="font-semibold text-ink tabular-nums">
              {minutes} min
            </span>
          </p>
        </div>
      ) : null}
    </div>
  );
}

function CardForm({
  flow,
  cardKey,
  label,
}: {
  flow: BookingFlow;
  cardKey: string;
  label: string;
}) {
  const { payment, business } = flow;
  const { live, phase, message, fields } = payment;
  const node = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [tries, setTries] = useState(0);
  useEffect(() => {
    const box = node.current;
    if (!live || !box) return;
    let current = true;
    let opened: CardFields | null = null;
    // Its own node each time: Stripe refuses one it has already filled.
    const seat = document.createElement("div");
    box.append(seat);
    const failed = () => current && setState("failed");
    openCardFields({
      node: seat,
      cardKey,
      account: live.account,
      clientSecret: live.clientSecret,
      mode: live.mode,
      onReady: () => current && setState("ready"),
      onFail: failed,
    }).then((form) => {
      if (!current) return form.destroy();
      opened = form;
      fields.current = form;
    }, failed);
    return () => {
      current = false;
      fields.current = null;
      opened?.destroy();
      seat.remove();
    };
  }, [live, cardKey, fields, tries]);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void payment.pay();
      }}
    >
      {message ? (
        <Notice tone="error" title="Carte refusée : rien n’a été débité">
          {message}
        </Notice>
      ) : null}
      {state === "failed" ? (
        <Notice
          tone="offline"
          title="Le formulaire de carte ne s’affiche pas"
          action={
            <button
              type="button"
              className={linkAction}
              onClick={() => {
                setState("loading");
                setTries((count) => count + 1);
              }}
            >
              Réessayer
            </button>
          }
        >
          Rien n’a été débité. Vérifiez votre connexion, ou un bloqueur de
          contenu.
        </Notice>
      ) : null}
      <div
        className={state === "loading" ? "relative min-h-[210px]" : "relative"}
        hidden={state === "failed"}
      >
        {state === "loading" ? (
          <div className="absolute inset-0 flex flex-col gap-3" role="status">
            <span className="sr-only">Le formulaire de carte arrive…</span>
            <span className={`${styles.wait} h-[72px]`} />
            <span className="flex gap-3">
              <span className={`${styles.wait} h-[72px] flex-1`} />
              <span className={`${styles.wait} h-[72px] flex-1`} />
            </span>
          </div>
        ) : null}
        <div
          ref={node}
          className={state === "ready" ? styles.shown : styles.hidden}
        />
      </div>
      <Button
        type="submit"
        size="lg"
        fullWidth
        state={phase === "paying" ? "loading" : "idle"}
        loadingLabel="Votre banque répond…"
        disabled={state !== "ready"}
      >
        {label}
      </Button>
      <p className="flex items-start gap-2 text-[13px] leading-snug text-ink-soft">
        <LockIcon size={15} className="mt-px shrink-0" />
        <span>
          Carte traitée par Stripe. {business.name} ne voit jamais son numéro.
        </span>
      </p>
    </form>
  );
}

/** Her card was sent: only the salon's side says it is booked. */
function Awaiting({ flow }: { flow: BookingFlow }) {
  const { phase, held, resume, check } = flow.payment;
  const deposit = held?.policy.mode === "deposit";
  if (phase !== "late")
    return (
      <div
        role="status"
        className="flex items-center gap-4 rounded-2xl border border-line bg-paper-raised px-4 py-5"
      >
        <Spinner size={26} />
        <p className="flex flex-col gap-1">
          <span className="text-[16px] font-semibold text-ink">
            {phase === "checking"
              ? deposit
                ? "Paiement envoyé"
                : "Carte envoyée"
              : "Un instant"}
          </span>
          <span className="text-[14px] leading-snug text-ink-soft">
            Votre rendez-vous se confirme, restez sur cette page.
          </span>
        </p>
      </div>
    );
  const accepted = held?.sent === "yes";
  return (
    <Notice
      tone="warning"
      title="La confirmation prend un peu plus de temps"
      action={
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <button type="button" className={linkAction} onClick={check}>
            Vérifier à nouveau
          </button>
          {accepted ? null : (
            <button
              type="button"
              className={linkAction}
              onClick={() => void resume()}
            >
              Reprendre avec ma carte
            </button>
          )}
        </div>
      }
    >
      {accepted
        ? deposit
          ? "Votre paiement est bien parti. Ne payez pas une deuxième fois."
          : "Votre carte est bien enregistrée. Ne recommencez pas."
        : "Nous n’avons pas encore la réponse de votre banque. Reprendre ici ne peut pas vous débiter deux fois."}
    </Notice>
  );
}

/** It ended without an appointment: what is known, and what to do. */
function Ended({ flow }: { flow: BookingFlow }) {
  const { payment, business, actions } = flow;
  const { phase, held } = payment;
  const deposit = held?.policy.mode === "deposit";
  const untouched = phase === "expired" && held?.sent === "no";
  let title: string;
  let text: ReactNode;
  if (untouched) {
    title = "Le créneau n’est plus gardé";
    text =
      "Le temps prévu est écoulé et rien n’a été débité. Vos informations sont conservées : choisissez à nouveau votre créneau.";
  } else if (phase === "refunded") {
    title = "Votre paiement vous est rendu";
    text = `Le créneau n’était plus libre. Le remboursement a été accepté ; votre banque peut mettre quelques jours à l’afficher.`;
  } else if (phase === "refund_due") {
    title = "Le créneau n’était plus libre";
    text = `Votre paiement est arrivé trop tard : aucun rendez-vous n’a été pris et la somme doit vous être rendue. Contactez ${business.name} si vous avez une question.`;
  } else {
    title = "Aucun rendez-vous n’a été pris";
    text = deposit
      ? `Si un débit apparaît sur votre compte, contactez ${business.name} avant de payer à nouveau.`
      : `Contactez ${business.name} si vous avez un doute avant de recommencer.`;
  }
  return (
    <>
      <Notice tone={untouched ? "info" : "warning"} title={title}>
        {text}
      </Notice>
      <Button
        size="lg"
        fullWidth
        variant={untouched ? "primary" : "secondary"}
        onClick={untouched ? actions.chooseSlotAgain : actions.leavePayment}
      >
        {untouched ? "Choisir un créneau" : "Revenir aux prestations"}
      </Button>
    </>
  );
}

/** A payment she left in time: her slot is still hers, one tap away. */
export function PaymentNotice({ flow }: { flow: BookingFlow }) {
  const { held, phase, message, forget } = flow.payment;
  // Read when it appears: it goes by itself at the end of its time.
  const [now] = useState(() => Date.now());
  if (!held || held.sent !== "no" || (phase !== "none" && phase !== "opening"))
    return null;
  return (
    <Notice
      tone="info"
      title={`Votre créneau de ${wallTime(held.localStartsAt)} vous attend`}
      action={
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <button
            type="button"
            className={linkAction}
            disabled={flow.isSending}
            onClick={flow.actions.resumePayment}
          >
            {held.policy.mode === "deposit"
              ? "Reprendre le paiement"
              : "Reprendre avec ma carte"}
          </button>
          <button
            type="button"
            className={linkAction}
            disabled={flow.isSending}
            onClick={forget}
          >
            Laisser ce créneau
          </button>
        </div>
      }
    >
      {message ??
        `${held.quote.serviceName}, ${dayLabel(wallDate(held.localStartsAt))} : gardé encore ${minutesLeft(held.until, now)} min, rien n’est débité.`}
    </Notice>
  );
}

/** Asked, but not possible here: said before she fills anything. */
export function PaymentUnavailable({ flow }: { flow: BookingFlow }) {
  return (
    <Notice
      tone="warning"
      title="Pas de réservation en ligne pour cette prestation"
      action={
        <button
          type="button"
          className={linkAction}
          onClick={flow.actions.startOver}
        >
          Voir les prestations
        </button>
      }
    >
      Elle demande une carte, et ce n’est pas encore possible ici. Contactez{" "}
      {flow.business.name} pour prendre rendez-vous.
    </Notice>
  );
}
