"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { callAction } from "@/features/auth/client/call-action";
import { describeError } from "@/features/auth/client/error-copy";
import {
  requestCancellationAction,
  undoCancellationAction,
} from "@/features/platform-billing/actions";
import { longDate, type Summary } from "@/features/platform-billing/model";

const planName = { core: "Core", signature: "Signature" } as const;

/** Stop or resume, once: a lost answer is asked again as the same operation. */
function useSubscriptionChange(revision: number) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const operation = useRef<string | null>(null);

  async function send(action: typeof requestCancellationAction) {
    if (busy.current) return false;
    busy.current = true;
    setPending(true);
    setError(null);
    operation.current ??= crypto.randomUUID();
    const operationId = operation.current;
    const result = await callAction(() =>
      action({ expectedRevision: revision, operationId }),
    );
    busy.current = false;
    setPending(false);
    // Lost: the same operation again. Answered: the next one is another.
    if (result.ok || result.error.code !== "network") operation.current = null;
    if (!result.ok) setError(describeError(result.error).message);
    // The action read the page again: the new state comes with its props.
    return result.ok;
  }

  return { pending, error, send };
}

const card =
  "mx-auto mb-6 w-full max-w-[440px] rounded-[22px] bg-white p-5 ring-1 ring-black/[0.06]";
const pill =
  "mt-4 flex h-12 w-full items-center justify-center rounded-full bg-[#141414] text-[15px] font-semibold text-white transition-transform active:scale-[0.98] disabled:opacity-40";

/** Above the offers: it stops soon, or its last payment did not go through. */
export function SubscriptionNotice({ summary }: { summary: Summary }) {
  const { pending, error, send } = useSubscriptionChange(summary.revision);
  if (summary.state === "ended") return null;
  if (summary.cancellation) {
    // Past the end of what was paid: it stops at the next hour, for good.
    const at = summary.cancellation.effectiveAt;
    const reversible = summary.state !== "past_due";
    return (
      <section role="status" className={card}>
        <h2 className="text-[19px] leading-snug font-semibold text-[#141414]">
          {reversible
            ? `Ton abonnement s’arrête le ${longDate(at)}`
            : "Ton abonnement s’arrête dans l’heure"}
        </h2>
        <p className="mt-1.5 text-[15px] leading-relaxed text-black/65">
          {reversible
            ? `D’ici là, tu gardes tout. Rien d’autre ne sera prélevé.${
                summary.bookingStopsAt && summary.bookingStopsAt > at
                  ? ` Ta page prend encore des réservations jusqu’au ${longDate(summary.bookingStopsAt)}.`
                  : ""
              }`
            : "Rien d’autre ne sera prélevé."}
        </p>
        <Link
          href="/app/clients"
          className="mt-2 inline-flex min-h-11 items-center text-[14px] font-medium text-black/65 underline decoration-black/25 underline-offset-4 hover:text-[#141414]"
        >
          Récupérer mon fichier clients
        </Link>
        {reversible ? (
          <button
            type="button"
            disabled={pending}
            aria-busy={pending}
            onClick={() => void send(undoCancellationAction)}
            className={pill}
          >
            {pending ? "Un instant…" : "Reprendre mon abonnement"}
          </button>
        ) : null}
        {error ? (
          <p role="alert" className="mt-3 text-[14px] text-[#B3261E]">
            {error}
          </p>
        ) : null}
      </section>
    );
  }
  if (summary.state === "past_due")
    return (
      <section role="status" className={card}>
        <h2 className="text-[19px] leading-snug font-semibold text-[#141414]">
          Ton dernier paiement n’est pas passé
        </h2>
        <p className="mt-1.5 text-[15px] leading-relaxed text-black/65">
          Vérifie ta carte avec « Gérer mon paiement », plus bas.
          {summary.graceUntil
            ? ` Tu gardes tout jusqu’au ${longDate(summary.graceUntil)}.`
            : ""}
        </p>
      </section>
    );
  return null;
}

/** « Résilier » : what stops, when, and what stays, before it is confirmed. */
export function CancelSubscription({ summary }: { summary: Summary }) {
  const [open, setOpen] = useState(false);
  const { pending, error, send } = useSubscriptionChange(summary.revision);
  if (summary.cancellation || summary.state === "ended") return null;
  const upcoming = summary.upcomingAppointments;

  return (
    <div className="mt-8 flex justify-center">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-h-11 items-center px-3 text-[14px] font-medium text-black/60 underline decoration-black/25 underline-offset-4 hover:text-[#141414]"
      >
        Résilier mon abonnement
      </button>
      <ConfirmDialog
        open={open}
        title="Résilier ton abonnement ?"
        confirmLabel="Résilier"
        cancelLabel="Garder mon abonnement"
        state={pending ? "loading" : "idle"}
        onConfirm={() =>
          void send(requestCancellationAction).then((done) => {
            if (done) setOpen(false);
          })
        }
        onCancel={() => setOpen(false)}
      >
        <ul className="flex flex-col gap-3 text-[15px] leading-relaxed text-ink-soft">
          <li>
            {summary.renewsAt
              ? `Tu gardes ${planName[summary.plan]} jusqu’au ${longDate(summary.renewsAt)}. Rien n’est prélevé ensuite.`
              : "Ton abonnement s’arrête dans l’heure, et rien d’autre ne sera prélevé."}
          </li>
          <li>
            {summary.trial
              ? "Ta page s’arrête de prendre des réservations à cette date."
              : "Ta page prend encore des réservations pendant 7 jours, puis elle s’arrête."}{" "}
            Tes données restent là : ton agenda, ton fichier et ton site.
            {upcoming > 0
              ? ` ${upcoming === 1 ? "Ton rendez-vous à venir n’est pas annulé" : `Tes ${upcoming} rendez-vous à venir ne sont pas annulés`}.`
              : ""}
          </li>
          {summary.renewsAt ? (
            <li>Tu peux changer d’avis jusqu’à cette date.</li>
          ) : null}
        </ul>
        {error ? (
          <p role="alert" className="mt-4 text-[14px] text-danger">
            {error}
          </p>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
