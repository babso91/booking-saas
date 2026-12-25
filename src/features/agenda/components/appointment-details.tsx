"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { TextAreaField } from "@/components/ui/field";
import {
  CalendarIcon,
  ClockIcon,
  CoinsIcon,
  NoteIcon,
  UserIcon,
} from "@/components/ui/icons";
import type { AgendaAppointmentDto } from "@/features/agenda/data/agenda";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { AppointmentForms } from "@/features/client-forms/components/appointment-forms";

import { formatDuration, formatFullDate, timeOf } from "../client/dates";
import { formatPrice } from "../client/money";
import { timeWithOccurrence } from "../client/occurrence";
import { useVisitActions } from "../client/visit-actions";
import type { Zone } from "../client/zone";
import { AgendaError, TextAction } from "./agenda-error";
import { AppointmentHistory } from "./appointment-history";
import { RepeatAppointment } from "./repeat-appointment";
import { StatusBadge } from "./status-badge";
import {
  CardKept,
  IfAbsent,
  mattersWhoCancels,
  PaidOnline,
  useVisitMoney,
  WhoCancels,
  type Canceller,
} from "./visit-money";
import { FieldQuickActions } from "@/features/travel-zones/components/field-quick-actions";

type Transition = "completed" | "no_show" | "confirmed" | "cancelled";

const confirmCopy: Record<
  Transition,
  { title: string; description: string; label: string; danger?: boolean }
> = {
  completed: {
    title: "Marquer comme terminé ?",
    description: "Le rendez-vous a bien eu lieu.",
    label: "Marquer terminé",
  },
  no_show: {
    title: "Marquer une absence ?",
    description: "La personne ne s’est pas présentée. Le créneau reste occupé.",
    label: "Marquer une absence",
  },
  confirmed: {
    title: "Remettre en confirmé ?",
    description: "Pour corriger un statut posé par erreur.",
    label: "Remettre en confirmé",
  },
  cancelled: {
    title: "Annuler ce rendez-vous ?",
    description:
      "Le rendez-vous reste dans l’historique et le créneau est libéré. Cette annulation est définitive.",
    label: "Annuler le rendez-vous",
    danger: true,
  },
};

/**
 * Content of the appointment panel. Offers the transitions that make sense
 * for the current status (a convenience: the server keeps the state machine
 * and answers invalid_status_transition otherwise).
 */
export function AppointmentDetails({
  appointment,
  zone,
  businessName,
  travelEnabled = false,
  onEdit,
  onUpdated,
  onRefresh,
  onRepeated,
  frozenNow,
}: {
  appointment: AgendaAppointmentDto;
  /** The business zone sent by the server, or null (labels without offsets). */
  zone: Zone | null;
  /** Optional business display name used in 1-tap WhatsApp/SMS templates. */
  businessName?: string;
  /** True only when the business has activated home visits. */
  travelEnabled?: boolean;
  onEdit: () => void;
  onUpdated: (appointment: AgendaAppointmentDto) => void;
  onRefresh: () => Promise<UiError | null>;
  /** New dates were added to the agenda. */
  onRepeated: () => void;
  /** A preview's own time, on its invented day. */
  frozenNow?: number;
}) {
  const [pending, setPending] = useState<Transition | null>(null);
  const [confirming, setConfirming] = useState<Transition | null>(null);
  const [reason, setReason] = useState("");
  const [who, setWho] = useState<Canceller | null>(null);
  const [unsaid, setUnsaid] = useState(false);
  const whoField = useRef<HTMLInputElement>(null);
  const actions = useVisitActions();
  const money = useVisitMoney(appointment);
  const [error, setError] = useState<UiError | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Read once per opening: only used to explain why an action is unavailable.
  const [openedAt] = useState(() => frozenNow ?? Date.now());

  const date = appointment.localStartsAt.slice(0, 10);
  const start = timeWithOccurrence(
    timeOf(appointment.localStartsAt),
    appointment.startOccurrence,
    date,
    zone,
  );
  const started = openedAt >= Date.parse(appointment.startsAt);
  const status = appointment.status;

  const asksWho = mattersWhoCancels(money);
  const card = money.items.find((item) => item.state === "card");
  const paid = money.items.filter((item) => item !== card);

  function ask(transition: Transition) {
    setWho(null);
    setUnsaid(false);
    setConfirming(transition);
    if (transition === "cancelled" || transition === "no_show") money.read();
  }

  async function apply(transition: Transition) {
    if (pending) return;
    if (transition === "cancelled" && asksWho && !who) {
      setUnsaid(true);
      whoField.current?.focus();
      return;
    }
    setPending(transition);
    setError(null);
    const result = await callAction(() =>
      transition === "cancelled"
        ? actions.cancelAppointmentAction({
            appointmentId: appointment.id,
            expectedVersion: appointment.version,
            reason: reason.trim() || undefined,
            requestedByClient: who === "client",
          })
        : actions.setAppointmentStatusAction({
            appointmentId: appointment.id,
            expectedVersion: appointment.version,
            status: transition,
          }),
    );
    setPending(null);
    setConfirming(null);
    if (result.ok) {
      setReason("");
      onUpdated(result.data);
    } else {
      setError(result.error);
    }
  }

  async function refresh() {
    setRefreshing(true);
    const refreshError = await onRefresh();
    setRefreshing(false);
    setError(refreshError);
  }

  const copy = confirming ? confirmCopy[confirming] : null;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <StatusBadge status={status} className="self-start" />
        <p className="font-display text-[30px] leading-tight text-ink">
          {appointment.client.displayName}
        </p>
        <Link
          href={`/app/clients/${appointment.client.id}`}
          className="w-fit text-[14px] font-medium text-ink-soft underline decoration-line-strong underline-offset-4 hover:text-ink"
        >
          Voir sa fiche
          <span className="sr-only"> ({appointment.client.displayName})</span>
        </Link>
        <p className="text-[16px] text-ink-soft">{appointment.service.name}</p>
      </div>

      {error ? (
        <AgendaError
          error={error}
          subject="appointment"
          action={
            error.code === "stale_appointment" ? (
              <TextAction onClick={refresh} disabled={refreshing}>
                {refreshing ? "Actualisation…" : "Actualiser le rendez-vous"}
              </TextAction>
            ) : error.code === "network" ? (
              <TextAction onClick={() => setError(null)}>Fermer</TextAction>
            ) : undefined
          }
        />
      ) : null}

      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-line bg-paper p-4 text-[15px]">
        <Detail icon={<CalendarIcon size={17} />} label="Date">
          <span className="first-letter:uppercase">{formatFullDate(date)}</span>
        </Detail>
        <Detail icon={<ClockIcon size={17} />} label="Heure">
          {start} – {timeOf(appointment.localEndsAt)} ·{" "}
          {formatDuration(appointment.durationMinutes)}
        </Detail>
        <Detail
          icon={<span className="text-[15px] font-semibold">€</span>}
          label="Prix"
        >
          {formatPrice(appointment.priceCents, appointment.currency)}
          {appointment.travel && appointment.travel.travelFeeCents > 0 ? (
            <span className="text-ink-soft">
              {" "}
              +{" "}
              {formatPrice(
                appointment.travel.travelFeeCents,
                appointment.currency,
              )}{" "}
              de déplacement
            </span>
          ) : null}
          <span className="text-ink-muted">
            {" "}
            · prix convenu à la réservation
          </span>
        </Detail>
        {paid.length ? (
          <Detail icon={<CoinsIcon size={17} />} label="Payé en ligne">
            <PaidOnline items={paid} currency={appointment.currency} />
          </Detail>
        ) : null}
        {card ? (
          <Detail icon={<CoinsIcon size={17} />} label="Carte enregistrée">
            <CardKept item={card} currency={appointment.currency} />
          </Detail>
        ) : null}
        <Detail icon={<UserIcon size={17} />} label="Origine">
          {appointment.source === "public"
            ? "Réservé en ligne"
            : "Ajouté par toi"}
        </Detail>
        {appointment.internalNotes ? (
          <Detail icon={<NoteIcon size={17} />} label="Note interne">
            <span className="whitespace-pre-line">
              {appointment.internalNotes}
            </span>
          </Detail>
        ) : null}
        {appointment.cancellationReason ? (
          <Detail icon={<NoteIcon size={17} />} label="Motif d’annulation">
            {appointment.cancellationReason}
          </Detail>
        ) : null}
      </div>

      {businessName?.trim() ? (
        <FieldQuickActions
          appointmentId={appointment.id}
          businessName={businessName.trim()}
          clientDisplayName={appointment.client.displayName}
          serviceName={appointment.service.name}
          dateLabel={formatFullDate(date)}
          startTimeLabel={timeOf(appointment.localStartsAt)}
          serviceAddress={appointment.travel?.address}
          accessNotes={appointment.travel?.accessNotes}
          arrivalWindowMinutes={appointment.travel?.arrivalWindowMinutes}
          travelFeeCents={appointment.travel?.travelFeeCents}
          currency={appointment.currency}
          enRouteNotifiedAt={appointment.travel?.enRouteNotifiedAt}
          status={status}
          travelEnabled={travelEnabled}
          lazyLoad={travelEnabled && appointment.travel !== null}
        />
      ) : null}

      <AppointmentForms
        appointment={appointment}
        timeZone={zone?.timeZone}
        businessName={businessName?.trim()}
        ahead={status === "confirmed" && !started}
      />

      <div className="flex flex-col gap-2.5">
        <Button variant="secondary" size="md" fullWidth onClick={onEdit}>
          {status === "confirmed" ? "Modifier" : "Modifier la note"}
        </Button>
        {status === "confirmed" || status === "no_show" ? (
          <Button
            size="md"
            fullWidth
            disabled={!started}
            onClick={() => ask("completed")}
          >
            Marquer terminé
          </Button>
        ) : null}
        {status === "confirmed" ? (
          <Button
            variant="secondary"
            size="md"
            fullWidth
            disabled={!started}
            onClick={() => ask("no_show")}
          >
            Marquer une absence
          </Button>
        ) : null}
        {!started && status === "confirmed" ? (
          <p className="text-[13px] text-ink-muted">
            Terminé et absence sont disponibles une fois le rendez-vous
            commencé.
          </p>
        ) : null}
        {status === "completed" ? (
          <Link
            href={{
              pathname: "/app/money",
              query: { visit: appointment.id },
            }}
            className="flex h-11 items-center justify-center gap-2 rounded-xl bg-ink px-4 text-[15px] font-medium text-paper-raised"
          >
            <CoinsIcon size={18} /> Noter le paiement
          </Link>
        ) : null}
        {/* A home visit needs its address each time: noted one by one. */}
        {(status === "confirmed" || status === "completed") &&
        !appointment.travel ? (
          <RepeatAppointment
            appointment={appointment}
            zone={zone}
            onRepeated={onRepeated}
          />
        ) : null}
        {status === "completed" || status === "no_show" ? (
          <Button
            variant="ghost"
            size="md"
            fullWidth
            onClick={() => ask("confirmed")}
          >
            Remettre en confirmé
          </Button>
        ) : null}
        {status === "confirmed" ? (
          <Button
            variant="ghost"
            size="md"
            fullWidth
            onClick={() => ask("cancelled")}
          >
            <span className="text-danger">Annuler le rendez-vous</span>
          </Button>
        ) : null}
      </div>

      <AppointmentHistory
        key={appointment.version}
        appointmentId={appointment.id}
      />

      <ConfirmDialog
        open={confirming !== null}
        title={copy?.title ?? ""}
        description={copy?.description}
        confirmLabel={copy?.label ?? ""}
        tone={copy?.danger ? "danger" : "default"}
        state={pending ? "loading" : "idle"}
        onCancel={() => setConfirming(null)}
        confirmDisabled={
          money.state === "reading" &&
          (confirming === "cancelled" || confirming === "no_show")
        }
        onConfirm={() => confirming && apply(confirming)}
      >
        {confirming === "cancelled" ? (
          <div className="flex flex-col gap-5">
            <WhoCancels
              money={money}
              clientName={appointment.client.displayName}
              currency={appointment.currency}
              value={who}
              onChange={(value) => {
                setWho(value);
                setUnsaid(false);
              }}
              missing={unsaid}
              firstRef={whoField}
            />
            <TextAreaField
              label="Motif"
              optional
              rows={2}
              value={reason}
              maxLength={500}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Empêchement, maladie…"
            />
          </div>
        ) : confirming === "no_show" ? (
          <IfAbsent money={money} currency={appointment.currency} />
        ) : null}
      </ConfirmDialog>
    </div>
  );
}

function Detail({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <span
        className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-sand text-ink-soft"
        aria-hidden="true"
      >
        {icon}
      </span>
      <dl className="flex min-w-0 flex-col">
        <dt className="text-[12.5px] text-ink-muted">{label}</dt>
        <dd className="text-ink">{children}</dd>
      </dl>
    </div>
  );
}
