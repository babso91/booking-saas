"use client";

import { useEffect, useRef, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Spinner } from "@/components/ui/spinner";
import { formatPrice } from "@/features/agenda/client/money";
import type { BalanceDto } from "@/features/client-payments/contracts";
import { CardForm } from "@/features/public-booking/components/card-form";

import type { useHubRead } from "../client/session";
import { useBalance } from "../client/use-balance";
import type { ClientHubAppointmentDetailDto } from "../types";
import styles from "./balance.module.css";
import { HubErrorNotice, linkButton } from "./hub-parts";

type Visit = {
  businessId: string;
  appointment: ClientHubAppointmentDetailDto;
  cardKey: string;
};

export type BalanceRead = ReturnType<typeof useHubRead<BalanceDto>>;

/**
 * The rest of a visit, paid online when the professional offers it: a
 * receipt whose last part is only sketched until it is settled.
 */
export function AppointmentBalance({
  read,
  ...visit
}: Visit & { read: BalanceRead }) {
  if (read.status === "loading") return null;
  if (read.status === "error")
    return (
      <HubErrorNotice error={read.error} onRetry={read.reload}>
        {visit.appointment.status === "confirmed" ||
        visit.appointment.status === "completed"
          ? "Impossible de savoir s’il reste quelque chose à régler pour ce rendez-vous."
          : "Impossible de savoir si quelque chose doit vous être rendu pour ce rendez-vous."}
      </HubErrorNotice>
    );
  const { dueCents, paidCents, refunding, refundedCents } = read.data;
  return dueCents !== null || paidCents > 0 || refunding || refundedCents ? (
    <Receipt {...visit} initial={read.data} />
  ) : null;
}

function Receipt({
  businessId,
  appointment,
  cardKey,
  initial,
}: Visit & { initial: BalanceDto }) {
  const pay = useBalance({
    businessId,
    appointmentId: appointment.id,
    cardKey,
    initial,
  });
  const { balance, phase, live, justNow } = pay;
  const {
    totalCents,
    dueCents,
    paidCents,
    refunding,
    refundedCents,
    refundedByHandCents,
  } = balance;
  const onCard = refundedCents - refundedByHandCents;
  const salon = appointment.business.name;
  const price = (cents: number) => formatPrice(cents, appointment.currency);
  const title = useRef<HTMLHeadingElement>(null);
  // What she had in hand is gone: the keyboard comes back to the sum.
  const asked = phase === "card" || phase === "paying";
  const moved = useRef(false);
  useEffect(() => {
    if (moved.current) title.current?.focus({ preventScroll: true });
    moved.current = true;
    // The fields open under the sum: both come up together, off the bar.
    if (asked)
      title.current?.parentElement?.scrollIntoView?.({
        block: "start",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
  }, [asked, justNow]);

  const shown = dueCents ?? paidCents;
  const settled = dueCents === null && paidCents > 0;
  return (
    <section aria-label="Règlement" className={styles.section}>
      {pay.changed ? (
        <Notice
          title={
            dueCents === null
              ? "Il n’y a plus rien à régler en ligne"
              : "Le montant a changé"
          }
        >
          {dueCents === null
            ? pay.changed === "unsure"
              ? `Si un débit apparaît sur votre compte, contactez ${salon}.`
              : "Rien n’a été débité."
            : "Voici ce qu’il reste à régler. Rien n’a été débité."}
        </Notice>
      ) : null}
      {refunding || refundedCents ? (
        <div className={styles.back} data-done={!refunding || undefined}>
          <h2 className={styles.title}>
            {refunding ? null : <Tick />}
            {refunding
              ? "Un remboursement est en route"
              : refundedByHandCents
                ? "Déjà rendu"
                : "Rendu sur votre carte"}{" "}
            {refundedCents ? (
              <span className={styles.sum}>{price(refundedCents)}</span>
            ) : null}
          </h2>
          <p className={styles.note}>
            {refunding && refundedCents
              ? "Cette somme est déjà partie, une autre va suivre. "
              : ""}
            {refunding
              ? `La somme revient sur la carte qui a payé. Si elle tarde, contactez ${salon}.`
              : refundedByHandCents
                ? `${
                    onCard
                      ? `Dont ${price(onCard)} sur votre carte et ${price(refundedByHandCents)} en espèces ou par virement.`
                      : `${salon} vous a rendu cette somme en espèces ou par virement.`
                  } Une question ? Contactez ${salon}.`
                : `Votre banque peut mettre quelques jours à l’afficher. Une question ? Contactez ${salon}.`}
          </p>
        </div>
      ) : null}

      {shown > 0 ? (
        <div className={styles.ticket} data-settled={settled || undefined}>
          <dl className={styles.known}>
            <div>
              <dt>
                {totalCents > appointment.priceCents
                  ? "Total, déplacement compris"
                  : "Total"}
              </dt>
              <dd>{price(totalCents)}</dd>
            </div>
            <div>
              <dt>Déjà réglé</dt>
              <dd>{price(totalCents - shown)}</dd>
            </div>
          </dl>
          <span aria-hidden="true" className={styles.tear} />
          <div className={styles.rest}>
            <span
              aria-hidden="true"
              className={styles.fill}
              data-now={justNow || undefined}
            />
            <h2 ref={title} tabIndex={-1} className={styles.title}>
              {settled ? <Tick now={justNow} /> : null}
              {settled ? "Réglé en ligne" : "Reste à régler"}{" "}
              <span className={styles.sum}>{price(shown)}</span>
            </h2>

            {pay.error ? (
              <HubErrorNotice error={pay.error} onRetry={pay.open}>
                Le paiement n’a pas pu s’ouvrir. Rien n’a été débité.
              </HubErrorNotice>
            ) : null}
            {settled ? (
              <p className={styles.note}>Tout est réglé pour ce rendez-vous.</p>
            ) : phase === "idle" || phase === "opening" ? (
              <>
                <Button
                  size="lg"
                  fullWidth
                  state={phase === "opening" ? "loading" : "idle"}
                  loadingLabel="Le paiement s’ouvre"
                  onClick={pay.open}
                >
                  Payer {price(shown)}
                </Button>
                <p className={styles.note}>
                  Vous avez déjà réglé sur place ? Ne payez pas ici : {salon} ne
                  l’a peut-être pas encore noté.
                </p>
              </>
            ) : null}
            <Fold open={phase !== "idle" && phase !== "opening"}>
              {live ? (
                <div
                  className={styles.card}
                  data-sent={asked ? undefined : ""}
                  inert={!asked}
                >
                  <CardForm
                    live={live}
                    cardKey={cardKey}
                    fields={pay.fields}
                    payee={salon}
                    label={`Payer ${price(shown)}`}
                    paying={phase === "paying"}
                    refusal={pay.refusal}
                    onPay={pay.pay}
                  />
                </div>
              ) : null}
              {phase === "checking" ? (
                <div role="status" className={styles.wait}>
                  <Spinner size={26} />
                  <p>
                    <b>{pay.accepted ? "Paiement envoyé" : "Un instant"}</b>
                    La confirmation arrive, restez sur cette page.
                  </p>
                </div>
              ) : phase === "late" ? (
                <div className={styles.wait}>
                  <Notice
                    tone="warning"
                    title="La confirmation prend un peu plus de temps"
                    action={
                      <div className="flex flex-wrap gap-x-5 gap-y-2">
                        <button
                          type="button"
                          className={linkButton}
                          onClick={pay.check}
                        >
                          Vérifier à nouveau
                        </button>
                        {pay.accepted ? null : (
                          <button
                            type="button"
                            className={linkButton}
                            onClick={pay.open}
                          >
                            Reprendre avec ma carte
                          </button>
                        )}
                      </div>
                    }
                  >
                    {pay.accepted
                      ? "Votre paiement est bien parti. Ne payez pas une deuxième fois."
                      : "Nous n’avons pas encore la réponse de votre banque. Reprendre ici ne peut pas vous débiter deux fois."}
                  </Notice>
                </div>
              ) : null}
            </Fold>
          </div>
        </div>
      ) : null}
      <p role="status" className="sr-only">
        {settled && justNow ? `${price(paidCents)} réglés en ligne.` : ""}
      </p>
    </section>
  );
}

function Tick({ now }: { now?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        pathLength={1}
        data-now={now || undefined}
        d="M4.5 12.8 9.6 18 19.5 6.6"
      />
    </svg>
  );
}

/** What it holds grows from the button that asked for it. */
function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div className={styles.fold} data-open={open || undefined}>
      <div>{children}</div>
    </div>
  );
}
