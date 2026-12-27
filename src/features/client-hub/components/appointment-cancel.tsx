"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { ClientHubAppointmentDetailDto } from "../types";
import { cancelHubAppointment } from "../client/api";
import { longDay, timeOf } from "../client/format";
import { useAppointmentChange } from "../client/use-appointment-change";
import { formatPrice } from "@/features/agenda/client/money";
import type { BalanceRead } from "./balance";
import { HubErrorNotice } from "./hub-parts";

export function AppointmentCancellation({
  businessId,
  appointment,
  money,
  onChanged,
}: {
  businessId: string;
  appointment: ClientHubAppointmentDetailDto;
  /** What was paid online; null: nothing ever is here. */
  money: BalanceRead | null;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { pending, error, clearError, send } = useAppointmentChange();

  const actions = appointment.actions;
  if (!actions) return null;
  if (!actions.cancel.allowed) {
    return (
      <p className="text-[14px] leading-relaxed text-ink-soft">
        {actions.cancel.reason === "policy_cutoff_passed"
          ? "Le délai pour annuler en ligne est dépassé. Contactez directement l’établissement."
          : "L’annulation en ligne n’est pas ouverte pour ce rendez-vous. Contactez directement l’établissement."}
      </p>
    );
  }

  const { version } = actions;
  async function cancel() {
    const answer = await send("cancel", (requestId, signal) =>
      cancelHubAppointment(
        businessId,
        appointment.id,
        { requestId, expectedVersion: version },
        signal,
      ),
    );
    if (answer) setOpen(false);
    if (answer === "done") onChanged();
  }

  return (
    <div className="flex flex-col items-start gap-3">
      <Button
        variant="danger"
        disabled={pending}
        onClick={() => {
          clearError();
          setOpen(true);
          // What comes back depends on the hour: read again now.
          money?.reload();
        }}
      >
        Annuler ce rendez-vous
      </Button>
      {error ? (
        <HubErrorNotice
          error={error}
          onRetry={error.code === "network" ? () => void cancel() : onChanged}
        >
          {error.code === "network"
            ? "La réponse n’a pas été reçue. L’annulation a peut-être été enregistrée : réessayer vérifie la même demande."
            : "Le rendez-vous n’a pas pu être annulé. Actualisez ses informations avant de réessayer."}
        </HubErrorNotice>
      ) : null}
      <ConfirmDialog
        open={open}
        title="Annuler ce rendez-vous ?"
        description={`${appointment.serviceName} · ${longDay(appointment.startsAt, appointment.business.timezone)} à ${timeOf(appointment.startsAt, appointment.business.timezone)}`}
        confirmLabel="Confirmer l’annulation"
        cancelLabel="Garder mon rendez-vous"
        tone="danger"
        state={pending ? "loading" : "idle"}
        confirmDisabled={money?.status === "loading"}
        onConfirm={() => void cancel()}
        onCancel={() => setOpen(false)}
      >
        <div className="flex flex-col gap-4">
          {money ? (
            <WhatComesBack
              money={money}
              salon={appointment.business.name}
              currency={appointment.currency}
            />
          ) : null}
          <p>
            Le créneau sera libéré. Pour revenir, il faudra réserver à nouveau.
          </p>
        </div>
      </ConfirmDialog>
    </div>
  );
}

/** Of what was paid online, or a fee agreed: read before she confirms, never after. */
function WhatComesBack({
  money,
  salon,
  currency,
}: {
  money: BalanceRead;
  salon: string;
  currency: string;
}) {
  if (money.status === "loading")
    return (
      <p role="status" className="text-ink-soft">
        Un instant, on regarde ce qui vous sera rendu…
      </p>
    );
  if (money.status === "error")
    return (
      <HubErrorNotice error={money.error} onRetry={money.reload}>
        Impossible de dire ce qui vous sera rendu. Si vous avez payé en ligne,
        les conditions acceptées à la réservation s’appliquent.
      </HubErrorNotice>
    );
  const { ifCancelled: back, feeIfCancelled: fee } = money.data;
  const price = (cents: number) => formatPrice(cents, currency);
  if (fee !== null)
    return (
      <p className="font-medium text-ink">
        {fee
          ? `Il est trop tard pour annuler sans frais : ${price(fee)} pourront être prélevés sur votre carte, comme convenu à la réservation.`
          : "Vous annulez à temps : rien ne sera prélevé sur votre carte."}
      </p>
    );
  if (!back) return null;
  return back.refundCents === 0 ? (
    <p className="font-medium text-ink">
      {salon} garde les {price(back.keptCents)} payés en ligne, comme convenu à
      la réservation.
    </p>
  ) : (
    <dl className="flex flex-col gap-1 border-y border-line py-3 tabular-nums">
      <div className="flex items-baseline justify-between gap-4">
        <dt className="text-ink">Rendu sur votre carte</dt>
        <dd className="font-display text-[30px] leading-tight text-ink">
          {price(back.refundCents)}
        </dd>
      </div>
      {back.keptCents ? (
        <div className="flex items-baseline justify-between gap-4 text-ink-soft">
          <dt className="min-w-0 wrap-anywhere">Gardé par {salon}</dt>
          <dd className="shrink-0 font-semibold">{price(back.keptCents)}</dd>
        </div>
      ) : null}
    </dl>
  );
}
