"use client";

import Link from "next/link";

import { CheckIcon, ChevronRightIcon } from "@/components/ui/icons";
import {
  dateOf,
  dayNumber,
  formatDuration,
  formatFullDate,
  formatWeekdayShort,
  timeOf,
} from "@/features/agenda/client/dates";
import { initials } from "@/features/crm/client/format";
import { cn } from "@/lib/cn";

import { hatch, visitLookOf, visitLooks } from "../agenda/visit-look";
import {
  minutesUntil,
  positionOf,
  type TodayModel,
  type TodayVisit,
} from "../client/today-model";
import { DayBrief } from "../components/day-brief";
import { useToday, type TodayProps } from "../use-today";

// "Aujourd’hui" in Classique: her day as a printed programme. A band where
// each visit sits at its hour, who is there now (else who comes next), the
// programme in order, then her money and the week. All read from her agenda
// (TodayModel, as in every style); a client's note is only said to exist.

const visitHref = ({ appointment }: TodayVisit) =>
  ({
    pathname: "/app",
    query: { date: dateOf(appointment.localStartsAt), rdv: appointment.id },
  }) as const;

const eyebrow = "text-[13.5px] font-semibold text-accent-strong";
const card = "rounded-3xl border border-line bg-paper-raised px-5 py-5";

const nameOf = ({ appointment }: TodayVisit) => appointment.client.displayName;
const startOf = ({ appointment }: TodayVisit) =>
  timeOf(appointment.localStartsAt);
const endOf = ({ appointment }: TodayVisit) => timeOf(appointment.localEndsAt);

export function ClassiqueToday(props: TodayProps) {
  const { firstName, date, money } = props;
  const { now, model } = useToday(props);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 pt-5 pb-16 sm:px-6 lg:px-8 lg:pt-8">
        <h1 className="text-[14.5px] text-ink-soft first-letter:uppercase">
          <span className="sr-only">Aujourd’hui, </span>
          {formatFullDate(date)}
        </h1>
        <DayBrief model={model} firstName={firstName} className="-mt-4" />
        {model.visits.length || model.pauses.length ? (
          <DayBand model={model} now={now} />
        ) : null}
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-5">
            <Moment model={model} now={now} />
            {model.visits.length ? <Programme model={model} now={now} /> : null}
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            {money}
            <Week model={model} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** The whole day on one line: every visit at its hour, one tap from it. */
function DayBand({ model, now }: { model: TodayModel; now: number }) {
  const { span, visits, pauses, ticks, nowTime } = model;
  const place = (start: number, end: number) => {
    const from = positionOf(span, start);
    return {
      left: `${from}%`,
      width: `calc(${positionOf(span, end) - from}% - 2px)`,
    };
  };
  const hand = positionOf(span, now);
  // One label out of two when the day is long: they never touch on a phone.
  const step = Math.max(1, Math.ceil(ticks.length / 6));
  return (
    <section
      aria-label="Ta journée, heure par heure"
      className="relative pt-7 pb-6"
    >
      <div className="relative h-16 rounded-2xl bg-sand/60">
        {/* Under the visits: it never strikes a name through. */}
        {nowTime ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-7 -bottom-1 w-0.5 rounded-full bg-accent"
            style={{ left: `${hand}%` }}
          >
            <span
              className="absolute top-0 px-2 text-[13px] leading-none font-semibold whitespace-nowrap text-accent-strong tabular-nums"
              // Beside the hand, on the side that has room.
              style={hand > 60 ? { right: 0 } : { left: 0 }}
            >
              {nowTime}
            </span>
          </span>
        ) : null}
        {pauses.map((pause) => (
          <span
            key={pause.id}
            title={pause.label}
            className={cn("absolute inset-y-1 rounded-xl", hatch)}
            style={place(pause.start, pause.end)}
          />
        ))}
        {visits.map((visit) => {
          const { appointment, lane, lanes } = visit;
          const look = visitLookOf(appointment, now);
          return (
            <Link
              key={appointment.id}
              href={visitHref(visit)}
              aria-label={`${startOf(visit)}, ${nameOf(visit)}, ${visitLooks[look].label}`}
              className={cn(
                "absolute flex items-center justify-center overflow-hidden rounded-xl text-[13px] font-semibold transition-transform active:scale-95",
                visit.state === "now"
                  ? "bg-signature text-on-signature"
                  : visit.state === "upcoming"
                    ? "bg-ink text-paper"
                    : "bg-sand-deep text-ink-soft",
              )}
              style={{
                ...place(visit.start, visit.end),
                top: `calc(${(lane / lanes) * 100}% + 4px)`,
                height: `calc(${100 / lanes}% - 8px)`,
              }}
            >
              {initials(
                nameOf(visit),
                nameOf(visit).split(" ").slice(1).join(" "),
              )}
            </Link>
          );
        })}
      </div>
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 text-[12px] text-ink-muted tabular-nums"
      >
        {ticks.map((tick, index) =>
          index % step ? null : (
            <span
              key={tick.at}
              className="absolute bottom-0 whitespace-nowrap"
              style={{
                left: `${positionOf(span, tick.at)}%`,
                translate: `-${positionOf(span, tick.at)}%`,
              }}
            >
              {tick.label}
            </span>
          ),
        )}
      </div>
    </section>
  );
}

/** Who is there now, else who comes next, else what kind of day it is. */
function Moment({ model, now }: { model: TodayModel; now: number }) {
  const { currents, next, phase, closure, closures } = model;
  const shown = currents.length ? currents : next ? [next] : [];
  if (!shown.length) {
    const [title, text] =
      phase === "after"
        ? ["Journée terminée", "Plus aucun rendez-vous aujourd’hui."]
        : closure?.kind === "exceptional"
          ? [
              closure.reason ?? "Fermé",
              "Ton espace est fermé aujourd’hui : aucune réservation possible.",
            ]
          : closure
            ? ["Repos", "Ton espace est fermé aujourd’hui."]
            : [
                "Rien de prévu",
                closures.length
                  ? `Fermé ${closures.map(({ from, to }) => `de ${from} à ${to}`).join(", ")}. Le reste de la journée est libre.`
                  : "Ta journée est libre.",
              ];
    return (
      <section aria-label="Maintenant" className={card}>
        <p className="font-display text-[40px] leading-none text-ink">
          {title}
        </p>
        <p className="mt-2 text-[15px] text-ink-soft">{text}</p>
      </section>
    );
  }
  return (
    <section
      aria-label="Maintenant"
      className="rounded-3xl border border-accent/20 bg-accent-soft px-5 py-5"
    >
      {shown.map((visit) => {
        const during = visit.state === "now";
        const length = Math.max(1, visit.end - visit.start);
        const share = during ? ((now - visit.start) / length) * 100 : 0;
        const left = formatDuration(minutesUntil(visit.end, now));
        return (
          <article
            key={visit.appointment.id}
            className="relative not-first:mt-5 not-first:border-t not-first:border-line not-first:pt-5"
          >
            <p className={eyebrow}>
              {during
                ? "Créneau en cours"
                : `Prochain rendez-vous dans ${formatDuration(minutesUntil(visit.start, now))}`}
            </p>
            <h2 className="mt-1.5 font-display text-[44px] leading-[0.95] wrap-anywhere text-ink sm:text-[56px]">
              {/* The whole block opens the visit. */}
              <Link
                href={visitHref(visit)}
                className="after:absolute after:inset-0"
              >
                {nameOf(visit)}
              </Link>
            </h2>
            <p className="mt-2 flex flex-wrap items-center gap-x-2 text-[15.5px] text-ink-soft">
              {visit.appointment.service.name}
              <NoteMark visit={visit} />
            </p>
            {during ? (
              <>
                <span
                  role="progressbar"
                  aria-label="Avancement théorique du créneau"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(share)}
                  aria-valuetext={`fin prévue dans ${left}`}
                  className="mt-4 block h-1.5 overflow-hidden rounded-full bg-accent/15"
                >
                  <span
                    className="block h-full rounded-full bg-accent"
                    style={{ width: `${share}%` }}
                  />
                </span>
                <p className="mt-2 flex justify-between text-[13.5px] text-ink-soft tabular-nums">
                  <span>{startOf(visit)}</span>
                  <span>fin prévue dans {left}</span>
                  <span>{endOf(visit)}</span>
                </p>
              </>
            ) : (
              <p className="mt-1 text-[14.5px] text-ink-soft tabular-nums">
                {startOf(visit)} – {endOf(visit)}
              </p>
            )}
          </article>
        );
      })}
    </section>
  );
}

const NoteMark = ({ visit }: { visit: TodayVisit }) =>
  visit.appointment.internalNotes?.trim() ? (
    <span className="rounded-full border border-line-strong px-2 text-[12px] leading-5 text-ink-soft">
      Note
    </span>
  ) : null;

function Programme({ model, now }: { model: TodayModel; now: number }) {
  return (
    <section aria-labelledby="programme" className={card}>
      <h2
        id="programme"
        className="font-display text-[26px] leading-tight text-ink"
      >
        Le programme
      </h2>
      <ol className="mt-1 divide-y divide-line">
        {model.visits.map((visit) => {
          const { appointment, state } = visit;
          const look = visitLookOf(appointment, now);
          const over = state === "done";
          return (
            <li
              key={appointment.id}
              className="relative flex items-center gap-4 py-3.5"
            >
              <span
                className={cn(
                  "w-[4.2rem] shrink-0 font-display text-[27px] leading-none tabular-nums",
                  over
                    ? "text-ink-muted"
                    : state === "now"
                      ? "text-accent-strong"
                      : "text-ink",
                )}
              >
                {startOf(visit)}
              </span>
              <span className="min-w-0 flex-1">
                <Link
                  href={visitHref(visit)}
                  className={cn(
                    "text-[16px] font-semibold wrap-anywhere after:absolute after:inset-0",
                    over ? "text-ink-soft" : "text-ink",
                  )}
                >
                  {nameOf(visit)}
                </Link>
                <span className="flex flex-wrap items-center gap-x-2 text-[14px] text-ink-soft">
                  {appointment.service.name} ·{" "}
                  {formatDuration(appointment.durationMinutes)}
                  {over ? null : <NoteMark visit={visit} />}
                </span>
              </span>
              {look === "ahead" ? (
                <ChevronRightIcon
                  size={18}
                  className="shrink-0 text-ink-muted"
                />
              ) : (
                <span
                  className={cn(
                    "flex shrink-0 items-center gap-1 text-[13px] font-medium",
                    look === "now"
                      ? "text-accent-strong"
                      : look === "completed"
                        ? "text-success"
                        : look === "noShow"
                          ? "text-warning"
                          : "text-ink-muted",
                  )}
                >
                  {look === "completed" ? <CheckIcon size={14} /> : null}
                  {look === "now" ? "En cours" : visitLooks[look].label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** How full each day of the week is; a day opens in the agenda. */
function Week({ model }: { model: TodayModel }) {
  return (
    <section aria-labelledby="semaine" className={card}>
      <div className="flex items-baseline justify-between gap-3">
        <h2
          id="semaine"
          className="font-display text-[26px] leading-tight text-ink"
        >
          La semaine
        </h2>
        <p className="text-[14px] text-ink-soft">
          {model.weekVisits} rendez-vous
        </p>
      </div>
      <ol className="mt-4 grid grid-cols-7 gap-1.5">
        {model.week.map((day) => {
          const fill =
            day.bookableMinutes > 0
              ? Math.min(100, (day.bookedMinutes / day.bookableMinutes) * 100)
              : day.visits > 0
                ? 100
                : 0;
          return (
            <li key={day.date}>
              <Link
                href={{ pathname: "/app", query: { date: day.date } }}
                aria-current={day.isToday ? "date" : undefined}
                aria-label={`${formatFullDate(day.date)} : ${day.closed ? "fermé" : `${day.visits} rendez-vous, ${Math.round(fill)} % réservé`}`}
                className="flex flex-col items-center gap-1.5 text-[12.5px] text-ink-muted"
              >
                <span
                  className={cn(
                    "relative h-24 w-full overflow-hidden rounded-xl",
                    day.closed ? hatch : "bg-sand/70",
                  )}
                >
                  <span
                    className={cn(
                      "absolute inset-x-0 bottom-0 rounded-xl",
                      day.isToday ? "bg-accent" : "bg-ink/25",
                    )}
                    style={{ height: `${fill}%` }}
                  />
                </span>
                <span>{formatWeekdayShort(day.date)}</span>
                <span
                  className={cn(
                    "text-[15px] leading-none tabular-nums",
                    day.isToday ? "font-bold text-ink" : "text-ink-soft",
                  )}
                >
                  {dayNumber(day.date)}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
