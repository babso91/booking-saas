"use client";

import { useEffect, useState, type ReactNode, type Ref } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Spinner } from "@/components/ui/spinner";
import { formatPrice } from "@/features/agenda/client/money";

import { dayLabel, wallDate, wallTime } from "../client/business-time";
import { depositWords, minutesLeft } from "../client/payment-terms";
import { usePaymentLook } from "../client/payment-look";
import type { BookingFlow } from "../client/use-booking-flow";
import { isAwaited } from "../client/use-payment";
import { CardForm } from "./card-form";
import { HeldTime } from "./held-time";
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
    : phase === "leaving"
      ? "Un instant"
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
          live={live}
          cardKey={flow.cardKey}
          fields={payment.fields}
          payee={business.name}
          label={deposit ? `Payer ${amount}` : "Enregistrer ma carte"}
          paying={phase === "paying"}
          refusal={payment.message}
          onPay={() => void payment.pay()}
        />
      ) : isAwaited(phase) ||
        phase === "opening" ||
        phase === "leaving" ||
        phase === "none" ? (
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
  const look = usePaymentLook();
  const [now, setNow] = useState(() => Date.now());
  const counting = (phase === "card" || phase === "paying") && !!held;
  useEffect(() => {
    if (!counting) return;
    const timer = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(timer);
  }, [counting]);
  if (!held) return null;
  const { quote, localStartsAt, policy, amountCents, until } = held;
  return (
    <div
      className={styles.ticket}
      data-look={look}
      data-still={counting ? undefined : ""}
      // The whole hold is ten minutes: its drawing starts where it is.
      ref={(node) => {
        const left = Math.max(0, until - Date.now());
        node?.style.setProperty("--left", `${left}ms`);
        node?.style.setProperty("--from", `${Math.min(1, left / 600_000)}`);
      }}
    >
      <div className={styles.face}>
        {/* It runs out as the time does, without a ticking number. */}
        <HeldTime key={`${until}${counting}`} look={look} />
        <p className={styles.amount}>
          <span className={styles.sum}>
            {formatPrice(
              policy.mode === "deposit" ? amountCents : 0,
              quote.currency,
            )}
          </span>
          <span className={styles.kind}>
            {policy.mode === "deposit"
              ? depositWords[policy.label].of
              : "aujourd’hui"}
          </span>
        </p>
      </div>
      <p className={styles.visit}>
        <span>{quote.serviceName}</span>
        <span className="first-letter:uppercase">
          {dayLabel(wallDate(localStartsAt))}{" "}
          <span className="whitespace-nowrap">à {wallTime(localStartsAt)}</span>
        </span>
      </p>
      {counting ? (
        <p className={styles.kept}>
          Créneau gardé pour vous encore <b>{minutesLeft(until, now)} min</b>
        </p>
      ) : null}
    </div>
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
              : phase === "leaving"
                ? "Votre créneau se libère"
                : "Un instant"}
          </span>
          <span className="text-[14px] leading-snug text-ink-soft">
            {phase === "leaving"
              ? "Rien n’est débité."
              : "Votre rendez-vous se confirme, restez sur cette page."}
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
  const { held, phase, message } = flow.payment;
  // Read when it appears: it goes by itself at the end of its time.
  const [now] = useState(() => Date.now());
  if (
    held?.sent !== "no" ||
    (phase !== "none" && phase !== "opening" && phase !== "leaving")
  )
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
            onClick={flow.actions.leaveHeldSlot}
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
