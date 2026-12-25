"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  ArrowRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from "@/components/ui/icons";
import {
  cascade,
  PILL_CLASS,
  slideClass,
  useBackward,
  useLate,
  useTravelPill,
} from "@/components/ui/motion";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import {
  addDays,
  businessToday,
  dayLabel,
  dayParts,
  wallDate,
  wallTime,
} from "@/features/public-booking/client/business-time";
import { MOVE_KEEPS_DELAY } from "@/features/public-booking/client/payment-terms";
import { cn } from "@/lib/cn";

import { fetchRescheduleSlots, rescheduleHubAppointment } from "../client/api";
import { civilDate, daysUntil, longDay, timeOf } from "../client/format";
import { useHubRead } from "../client/session";
import { useAppointmentChange } from "../client/use-appointment-change";
import type { ClientHubRescheduleSlots } from "../data/appointment-actions";
import type { ClientHubAppointmentDetailDto } from "../types";
import { DateTile, HubErrorNotice, linkButton } from "./hub-parts";

const WEEK = 7;
/** The furthest a business may open its bookings (365 days). */
const LAST_PAGE = Math.floor(365 / WEEK);

type Slot = ClientHubRescheduleSlots["slots"][number];

/** Another time for the same visit: same service, length and price. */
export function AppointmentMove({
  businessId,
  appointment,
  paidOnline,
  cardKept,
  onMoved,
  onStale,
}: {
  businessId: string;
  appointment: ClientHubAppointmentDetailDto;
  paidOnline: boolean;
  /** Kept when booking, for a fee: nothing taken yet. */
  cardKept: boolean;
  onMoved: () => void;
  /** It is not what the page shows any more: read it again. */
  onStale: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [slot, setSlot] = useState<Slot | null>(null);
  // Taken meanwhile: the times are read again.
  const [run, setRun] = useState(0);
  const { pending, error, clearError, send } = useAppointmentChange();

  const actions = appointment.actions;
  if (!actions) return null;
  const { version, reschedule } = actions;
  if (!reschedule.allowed)
    return reschedule.reason === "policy_cutoff_passed" ? (
      <p className="text-[14px] leading-relaxed text-ink-soft">
        Le délai pour déplacer ce rendez-vous en ligne est dépassé.
      </p>
    ) : null;

  const zone = appointment.business.timezone;

  async function move() {
    if (!slot) return;
    const { startsAt } = slot;
    const answer = await send(`move:${startsAt}`, (requestId, signal) =>
      rescheduleHubAppointment(
        businessId,
        appointment.id,
        { requestId, expectedVersion: version, startsAt },
        signal,
      ),
    );
    if (answer === "done") {
      setOpen(false);
      onMoved();
    } else if (answer?.code === "slot_unavailable") {
      setSlot(null);
      setRun((value) => value + 1);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        variant="secondary"
        onClick={() => {
          clearError();
          setSlot(null);
          setOpen(true);
        }}
      >
        Déplacer ce rendez-vous
      </Button>
      {reschedule.deadlineAt ? (
        <p className="text-[13.5px] text-ink-muted">
          Possible en ligne jusqu’au {longDay(reschedule.deadlineAt, zone)} à{" "}
          {timeOf(reschedule.deadlineAt, zone)}.
        </p>
      ) : null}
      <Sheet
        open={open}
        onClose={() => {
          if (!pending) setOpen(false);
        }}
        title="Choisir un autre moment"
        placement="center"
        footer={
          <Button
            fullWidth
            state={pending ? "loading" : "idle"}
            disabled={!slot}
            onClick={() => void move()}
          >
            {slot ? "Confirmer ce nouveau moment" : "Choisissez un créneau"}
          </Button>
        }
      >
        <div className="flex flex-col gap-5">
          <FromTo appointment={appointment} slot={slot} />
          {error?.code === "slot_unavailable" ? (
            <Notice tone="warning" title="Ce créneau vient d’être pris">
              Votre rendez-vous n’a pas bougé. Choisissez un autre moment.
            </Notice>
          ) : error ? (
            <HubErrorNotice
              error={error}
              onRetry={
                error.code === "network"
                  ? () => void move()
                  : () => {
                      setOpen(false);
                      onStale();
                    }
              }
            >
              {error.code === "network"
                ? "La réponse n’a pas été reçue. Le déplacement a peut-être été enregistré : réessayer vérifie la même demande."
                : "Le rendez-vous n’a pas pu être déplacé : il a peut-être changé entre-temps."}
            </HubErrorNotice>
          ) : null}
          <MovePicker
            key={run}
            businessId={businessId}
            appointment={appointment}
            slot={slot}
            onSlot={(next) => {
              clearError();
              setSlot(next);
            }}
          />
          <p className="text-[13.5px] leading-relaxed text-ink-muted">
            Même prestation, même durée, même prix.
            {paidOnline
              ? " Ce que vous avez payé en ligne suit le rendez-vous."
              : ""}
            {paidOnline || cardKept ? ` ${MOVE_KEEPS_DELAY}` : ""}
          </p>
        </div>
      </Sheet>
    </div>
  );
}

/** Where it is, where it goes: the second page fills in once chosen. */
function FromTo({
  appointment,
  slot,
}: {
  appointment: ClientHubAppointmentDetailDto;
  slot: Slot | null;
}) {
  const zone = appointment.business.timezone;
  return (
    <div className="flex items-center justify-between gap-2 rounded-[22px] border border-line bg-paper-raised p-3 sm:p-4">
      <div className="flex min-w-0 items-center gap-2.5">
        <DateTile iso={appointment.startsAt} timeZone={zone} muted />
        <p className="text-[13px] leading-snug text-ink-muted">
          Prévu
          <span className="sr-only">
            {" "}
            {longDay(appointment.startsAt, zone)} à
          </span>
          <span className="block text-[16px] font-semibold text-ink-soft tabular-nums">
            {timeOf(appointment.startsAt, zone)}
          </span>
        </p>
      </div>
      <ArrowRightIcon size={18} className="shrink-0 text-ink-muted" />
      <div aria-live="polite" className="flex min-w-0 items-center gap-2.5">
        {slot ? (
          <span key={slot.startsAt} className="motion-safe:animate-message">
            <DateTile iso={slot.startsAt} timeZone={zone} />
          </span>
        ) : (
          <span
            aria-hidden="true"
            className="h-[84px] w-[60px] shrink-0 rounded-2xl border border-dashed border-line-strong"
          />
        )}
        <p className="text-[13px] leading-snug text-ink-muted">
          {slot ? "Nouveau" : "À choisir"}
          {slot ? (
            <span className="sr-only">
              {" "}
              {dayLabel(wallDate(slot.localStartsAt))} à
            </span>
          ) : null}
          <span className="block min-h-6 text-[16px] font-semibold text-ink tabular-nums">
            {slot ? wallTime(slot.localStartsAt) : null}
          </span>
        </p>
      </div>
    </div>
  );
}

const arrow =
  "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-ink-soft hover:bg-sand disabled:cursor-not-allowed disabled:opacity-30";

/** A week of the business at a time, read whole: full days say so at once. */
function MovePicker({
  businessId,
  appointment,
  slot,
  onSlot,
}: {
  businessId: string;
  appointment: ClientHubAppointmentDetailDto;
  slot: Slot | null;
  onSlot: (slot: Slot) => void;
}) {
  const zone = appointment.business.timezone;
  const [today] = useState(() => businessToday(zone));
  const [page, setPage] = useState(() =>
    Math.max(0, Math.floor(daysUntil(appointment.startsAt, zone) / WEEK)),
  );
  const [asked, setAsked] = useState<string | null>(null);
  const days = Array.from({ length: WEEK }, (_, index) =>
    addDays(today, page * WEEK + index),
  );
  const read = useHubRead(
    `${businessId}:${appointment.id}:move:${days[0]}`,
    (signal) => fetchRescheduleSlots(businessId, appointment.id, days, signal),
  );
  const slotsOf = (day: string) =>
    read.status === "ready"
      ? (read.data.find((item) => item.date === day)?.slots ?? [])
      : [];
  // Near the day it was, unless another one was chosen.
  const planned = civilDate(appointment.startsAt, zone);
  const open = days.filter((day) => slotsOf(day).length > 0);
  const day =
    open.find((item) => item === asked) ??
    open.find((item) => item >= planned) ??
    open.at(-1) ??
    null;
  const slow = useLate(read.status === "loading");
  const pageBack = useBackward(page);
  const dayBack = useBackward(day ?? "");
  const { container, pill } = useTravelPill<HTMLDivElement>(`${page}:${day}`);
  const turn = (next: number) => {
    setPage(next);
    setAsked(null);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => turn(page - 1)}
          disabled={page === 0}
          aria-label="Semaine précédente"
          className={arrow}
        >
          <ChevronLeftIcon size={18} />
        </button>
        <p
          className="text-center text-[14px] text-balance text-ink-soft"
          aria-live="polite"
        >
          Du {dayLabel(days[0]!)} au {dayLabel(days.at(-1)!)}
        </p>
        <button
          type="button"
          onClick={() => turn(page + 1)}
          disabled={page >= LAST_PAGE}
          aria-label="Semaine suivante"
          className={arrow}
        >
          <ChevronRightIcon size={18} />
        </button>
      </div>
      <div
        key={page}
        ref={container}
        className={cn(
          "relative isolate grid grid-cols-7 gap-1 sm:gap-1.5",
          slideClass(pageBack),
        )}
      >
        <span
          ref={pill}
          aria-hidden="true"
          className={cn(PILL_CLASS, "-z-10 rounded-2xl bg-ink")}
        />
        {days.map((item) => {
          const parts = dayParts(item);
          const full = read.status === "ready" && !open.includes(item);
          return (
            <button
              key={item}
              type="button"
              disabled={read.status !== "ready" || full}
              aria-pressed={item === day}
              onClick={() => setAsked(item)}
              className={cn(
                "flex min-w-0 cursor-pointer flex-col items-center gap-0.5 rounded-2xl border px-0.5 py-2 transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-default",
                item === day
                  ? "border-ink text-paper-raised"
                  : full
                    ? "border-transparent text-ink-muted"
                    : "border-line text-ink hover:border-line-strong",
              )}
            >
              <span className="text-[11.5px] capitalize">{parts.weekday}</span>
              <span
                className={cn(
                  "text-[17px] leading-none font-semibold",
                  full && "font-normal line-through decoration-1",
                )}
              >
                {parts.day}
              </span>
              <span className="text-[11.5px]">{parts.month}</span>
              <span className="sr-only">
                , {dayLabel(item)}
                {full ? ", aucun créneau" : ""}
              </span>
            </button>
          );
        })}
      </div>

      {read.status === "error" ? (
        <HubErrorNotice error={read.error} onRetry={read.reload}>
          Les créneaux n’ont pas pu être chargés.
        </HubErrorNotice>
      ) : read.status === "loading" ? (
        <div
          aria-busy="true"
          className={cn("min-h-[104px]", !slow && "invisible")}
        >
          <p role="status" className="sr-only">
            Recherche des créneaux disponibles…
          </p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {[0, 1, 2, 3, 4, 5].map((key) => (
              <span
                key={key}
                className="h-12 animate-pulse rounded-xl bg-sand/60"
              />
            ))}
          </div>
        </div>
      ) : day ? (
        <ul
          key={day}
          aria-label={`Créneaux du ${dayLabel(day)}`}
          className={cn(
            "grid min-h-[104px] grid-cols-3 content-start gap-2 sm:grid-cols-4",
            slideClass(dayBack),
          )}
        >
          {slotsOf(day).map((item, position) => {
            const selected = item.startsAt === slot?.startsAt;
            return (
              <li
                key={item.startsAt}
                className="motion-safe:animate-message"
                style={cascade(position)}
              >
                <button
                  type="button"
                  aria-pressed={selected}
                  aria-label={`${dayLabel(day)} à ${wallTime(item.localStartsAt)}`}
                  onClick={() => onSlot(item)}
                  className={cn(
                    "h-12 w-full cursor-pointer rounded-xl border text-[15.5px] font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                    selected
                      ? "border-ink bg-ink text-paper-raised"
                      : "border-line bg-paper-raised text-ink hover:border-line-strong",
                  )}
                >
                  {wallTime(item.localStartsAt)}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="flex min-h-[104px] flex-col items-start gap-3">
          <p role="status" className="text-[15px] text-ink-soft">
            Aucun créneau libre cette semaine-là.
          </p>
          {page < LAST_PAGE ? (
            <button
              type="button"
              className={linkButton}
              onClick={() => turn(page + 1)}
            >
              Voir la semaine suivante
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
