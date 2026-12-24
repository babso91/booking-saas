"use client";

import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { MinusIcon, PlusIcon, RepeatIcon } from "@/components/ui/icons";
import { cascade, useHeightTween } from "@/components/ui/motion";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import type { SeriesPreview } from "@/features/appointment-series/data";
import type { AgendaAppointmentDto } from "@/features/agenda/data/agenda";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { describeError } from "@/features/auth/client/error-copy";
import { cn } from "@/lib/cn";
import { addDaysToLocalDate } from "@/lib/time/local-date";

import {
  dateOf,
  formatDuration,
  formatFullDate,
  formatWeekdayLong,
  minutesOf,
  timeFromMinutes,
  timeOf,
} from "../client/dates";
import { formatPrice } from "../client/money";
import { occurrenceLabel } from "../client/occurrence";
import {
  fingerprintOf,
  requestKeyFor,
  type RequestKey,
} from "../client/request-id";
import { useVisitActions } from "../client/visit-actions";
import type { Zone } from "../client/zone";
import { TextAction } from "./agenda-error";

/** The server's limit for one series (docs/APPOINTMENT_SERIES_CONTRACT.md). */
const MAX_DATES = 12;

type Occurrence = SeriesPreview["occurrences"][number];
type Read =
  | { status: "loading"; last: SeriesPreview | null }
  | { status: "ready"; data: SeriesPreview }
  | { status: "error"; error: UiError };

/**
 * « Répéter » : the same visit again, every few weeks. Dates, price and
 * clashes are the server's preview, read again at each change; nothing
 * exists before she confirms, then every date or none.
 */
export function RepeatAppointment({
  appointment,
  zone,
  onRepeated,
}: {
  appointment: AgendaAppointmentDto;
  zone: Zone | null;
  onRepeated: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [added, setAdded] = useState<{ count: number; last: string } | null>(
    null,
  );

  return (
    <div className="flex flex-col gap-2.5">
      {added ? (
        <Notice tone="success">
          {added.count > 1
            ? `${added.count} rendez-vous ajoutés, jusqu’au ${formatFullDate(added.last)}.`
            : `Rendez-vous ajouté le ${formatFullDate(added.last)}.`}
        </Notice>
      ) : null}
      <Button
        variant="secondary"
        size="md"
        fullWidth
        icon={<RepeatIcon size={17} />}
        onClick={() => setOpen(true)}
      >
        Répéter ce rendez-vous
      </Button>
      <Sheet
        open={open}
        onClose={() => {
          if (!pending) setOpen(false);
        }}
        title="Répéter"
        description={`${appointment.client.displayName} · ${appointment.service.name}`}
        placement="center"
      >
        <SeriesPicker
          appointment={appointment}
          zone={zone}
          pending={pending}
          onPending={setPending}
          onAdded={(count, last) => {
            setAdded({ count, last });
            setOpen(false);
            onRepeated();
          }}
        />
      </Sheet>
    </div>
  );
}

function SeriesPicker({
  appointment,
  zone,
  pending,
  onPending,
  onAdded,
}: {
  appointment: AgendaAppointmentDto;
  zone: Zone | null;
  pending: boolean;
  onPending: (pending: boolean) => void;
  onAdded: (count: number, last: string) => void;
}) {
  const { previewSeriesAction, commitSeriesAction } = useVisitActions();
  const [every, setEvery] = useState(4);
  const [count, setCount] = useState(3);
  const [run, setRun] = useState(0);
  const [read, setRead] = useState<Read>({ status: "loading", last: null });
  /** What she changed: a date left out, or the hour chosen for it. */
  const [picks, setPicks] = useState<Record<string, string | null>>({});
  const [error, setError] = useState<UiError | null>(null);
  const key = useRef<RequestKey | null>(null);
  const list = useRef<HTMLDivElement>(null);
  // Navigational only: the server says which dates are really ahead.
  const [today] = useState(() => new Date().toISOString().slice(0, 10));

  const local = appointment.localStartsAt;
  let first = addDaysToLocalDate(dateOf(local), every * 7);
  // An old visit starts again from the next date of its rhythm.
  while (first < today) first = addDaysToLocalDate(first, every * 7);

  useEffect(() => {
    let current = true;
    // A few taps on « + » are one question.
    const timer = setTimeout(() => {
      void callAction(() =>
        previewSeriesAction({
          clientId: appointment.client.id,
          serviceId: appointment.service.id,
          optionChoiceIds: appointment.options.map((item) => item.choiceId),
          firstLocalStart: `${first}T${timeOf(local)}`,
          repeatEveryWeeks: every,
          end: { count },
        }),
      ).then((result) => {
        if (!current) return;
        setPicks({});
        setRead(
          result.ok
            ? { status: "ready", data: result.data }
            : { status: "error", error: result.error },
        );
      });
    }, 220);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [appointment, local, first, every, count, run, previewSeriesAction]);

  /** The dates shown are no longer the ones asked for. */
  function ask(change: () => void) {
    change();
    setRead((now) => ({
      status: "loading",
      last:
        now.status === "ready"
          ? now.data
          : now.status === "loading"
            ? now.last
            : null,
    }));
  }
  const change = (apply: () => void) =>
    ask(() => {
      setError(null);
      apply();
    });

  const shown = read.status === "ready" ? read.data : null;
  const preview =
    shown ?? (read.status === "loading" ? (read.last ?? null) : null);
  useHeightTween(list, `${preview?.previewVersion}:${read.status}`);

  /** The instant kept for a date; null: left out, or to be chosen. */
  const chosen = (item: Occurrence) =>
    item.key in picks
      ? picks[item.key]!
      : item.state === "available"
        ? item.utcCandidates[0]!
        : null;
  const selected = (shown?.occurrences ?? []).flatMap((item) => {
    const startsAt = chosen(item);
    return startsAt
      ? [{ key: item.key, startsAt, day: dateOf(item.requestedLocalStart) }]
      : [];
  });

  async function commit() {
    if (pending || !shown || !selected.length) return;
    onPending(true);
    setError(null);
    const command = {
      previewVersion: shown.previewVersion,
      selected: selected.map(({ key, startsAt }) => ({ key, startsAt })),
    };
    key.current = requestKeyFor(key.current, fingerprintOf(command));
    const requestId = key.current.id;
    const result = await callAction(() =>
      commitSeriesAction({ requestId, ...command }),
    );
    onPending(false);
    if (result.ok) {
      onAdded(selected.length, selected.at(-1)!.day);
      return;
    }
    setError(result.error);
    // The agenda, the price or the preview moved: the dates are read again.
    if (
      ["calendar_conflict", "quote_changed", "series_stale"].includes(
        result.error.code,
      )
    )
      ask(() => setRun((value) => value + 1));
  }

  const failure = error ? describeError(error) : null;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-3">
        <Stepper
          label="Toutes les"
          unit={every > 1 ? "semaines" : "semaine"}
          value={every}
          max={52}
          less="Moins de semaines"
          more="Plus de semaines"
          disabled={pending}
          onChange={(value) => change(() => setEvery(value))}
        />
        <Stepper
          label="Encore"
          unit="fois"
          value={count}
          max={MAX_DATES}
          less="Moins de rendez-vous"
          more="Plus de rendez-vous"
          disabled={pending}
          onChange={(value) => change(() => setCount(value))}
        />
      </div>

      {failure ? (
        <Notice
          tone={error!.code === "network" ? "offline" : "warning"}
          title={failure.title}
        >
          {failure.message}
        </Notice>
      ) : null}

      <div ref={list}>
        {read.status === "error" ? (
          <Notice
            tone={read.error.code === "network" ? "offline" : "error"}
            title={describeError(read.error).title}
            action={
              <TextAction onClick={() => ask(() => setRun((n) => n + 1))}>
                Réessayer
              </TextAction>
            }
          >
            {describeError(read.error).message}
          </Notice>
        ) : (
          <fieldset
            aria-busy={read.status === "loading"}
            disabled={pending || read.status === "loading"}
            className={cn(
              "transition-opacity duration-200",
              read.status === "loading" && "opacity-55",
            )}
          >
            <legend className="mb-2 text-[14px] text-ink-muted">
              Le {formatWeekdayLong(first)} à {timeOf(local)}
            </legend>
            <ol className="relative flex flex-col">
              {/* The thread the dates hang on. */}
              <span
                aria-hidden="true"
                className="absolute top-6 bottom-6 left-[21px] w-px bg-line-strong"
              />
              {preview
                ? preview.occurrences.map((item, position) => (
                    <DateRow
                      key={`${item.key}:${item.requestedLocalStart}`}
                      item={item}
                      position={position}
                      zone={zone}
                      startsAt={chosen(item)}
                      onPick={(startsAt) =>
                        setPicks({ ...picks, [item.key]: startsAt })
                      }
                    />
                  ))
                : Array.from({ length: count }, (_, index) => (
                    <li key={index} className="flex h-14 items-center gap-4">
                      <span className="relative ml-[11px] size-[21px] shrink-0 rounded-full border border-line-strong bg-paper-raised" />
                      <span className="h-4 w-40 animate-pulse rounded bg-sand" />
                    </li>
                  ))}
            </ol>
          </fieldset>
        )}
      </div>

      <div className="flex flex-col gap-3">
        {shown ? (
          <p className="text-[14px] text-ink-soft">
            {formatPrice(shown.quote.priceCents, appointment.currency)} et{" "}
            {formatDuration(shown.quote.durationMinutes)} à chaque fois
            {shown.quote.priceCents !== appointment.priceCents
              ? ", au tarif d’aujourd’hui"
              : ""}
            . Chaque date reste indépendante : tu peux en déplacer ou en annuler
            une seule.
          </p>
        ) : null}
        <Button
          fullWidth
          state={pending ? "loading" : "idle"}
          loadingLabel="Un instant…"
          disabled={!selected.length}
          onClick={() => void commit()}
        >
          {selected.length > 1
            ? `Ajouter ${selected.length} rendez-vous`
            : selected.length
              ? "Ajouter ce rendez-vous"
              : read.status === "loading"
                ? "Lecture des dates…"
                : "Aucune date choisie"}
        </Button>
      </div>
    </div>
  );
}

function DateRow({
  item,
  position,
  zone,
  startsAt,
  onPick,
}: {
  item: Occurrence;
  position: number;
  zone: Zone | null;
  startsAt: string | null;
  onPick: (startsAt: string | null) => void;
}) {
  const id = useId();
  const day = dateOf(item.requestedLocalStart);
  const free =
    (item.state === "available" || item.state === "nonexistent") &&
    item.utcCandidates.length > 0;
  const why = {
    available: null,
    ambiguous: "On change d’heure ce jour-là : choisis laquelle.",
    conflict: "Déjà pris",
    outside_horizon: "Trop loin, un an au plus",
    nonexistent: `Cette heure n’existe pas ce jour-là : ce serait ${timeFromMinutes(minutesOf(item.requestedLocalStart) + 60)}.`,
  }[item.state];
  return (
    <li
      className="motion-safe:animate-message"
      style={cascade(position)}
      data-state={item.state}
    >
      <label
        className={cn(
          "flex min-h-14 items-center gap-4 rounded-2xl py-2 pr-2",
          free ? "cursor-pointer" : "cursor-default",
        )}
      >
        <span className="relative ml-[11px] flex size-[21px] shrink-0 rounded bg-paper-raised">
          <input
            type="checkbox"
            checked={startsAt !== null}
            disabled={!free}
            aria-describedby={why ? id : undefined}
            onChange={(event) =>
              onPick(event.target.checked ? item.utcCandidates[0]! : null)
            }
            className="size-full cursor-[inherit] accent-[var(--ink)] disabled:opacity-40"
          />
        </span>
        <span className="flex min-w-0 flex-col">
          <span
            className={cn(
              "text-[16px] first-letter:uppercase",
              startsAt ? "font-semibold text-ink" : "text-ink-muted",
              item.state === "conflict" && "line-through decoration-1",
            )}
          >
            {formatFullDate(day)}
          </span>
          {why ? (
            <span id={id} className="text-[13px] text-ink-muted">
              {why}
            </span>
          ) : null}
        </span>
      </label>
      {item.state === "ambiguous" ? (
        <div className="flex flex-col pb-2 pl-12">
          {item.utcCandidates.map((candidate, index) => (
            <label
              key={candidate}
              className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[14.5px] text-ink"
            >
              <input
                type="radio"
                name={`${id}-hour`}
                checked={startsAt === candidate}
                onChange={() => onPick(candidate)}
                className="size-4.5 accent-[var(--ink)]"
              />
              {timeOf(item.requestedLocalStart)},{" "}
              {occurrenceLabel(index === 0 ? "first" : "second", day, zone)}
            </label>
          ))}
        </div>
      ) : null}
    </li>
  );
}

function Stepper({
  label,
  unit,
  value,
  max,
  less,
  more,
  disabled,
  onChange,
}: {
  label: string;
  unit: string;
  value: number;
  max: number;
  less: string;
  more: string;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  const button =
    "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-ink transition-transform hover:bg-sand active:scale-95 disabled:cursor-not-allowed disabled:opacity-30";
  return (
    <div
      role="group"
      aria-label={`${label} ${value} ${unit}`}
      className="flex flex-col items-center rounded-2xl border border-line bg-paper px-1 pt-3 pb-2"
    >
      <span className="text-[13px] text-ink-muted">{label}</span>
      <div className="flex w-full items-center justify-between">
        <button
          type="button"
          aria-label={less}
          disabled={disabled || value <= 1}
          onClick={() => onChange(value - 1)}
          className={button}
        >
          <MinusIcon size={18} />
        </button>
        <output
          aria-live="polite"
          className="font-display text-[34px] leading-none text-ink tabular-nums"
        >
          {value}
        </output>
        <button
          type="button"
          aria-label={more}
          disabled={disabled || value >= max}
          onClick={() => onChange(value + 1)}
          className={button}
        >
          <PlusIcon size={18} />
        </button>
      </div>
      <span className="text-[13px] text-ink-muted">{unit}</span>
    </div>
  );
}
