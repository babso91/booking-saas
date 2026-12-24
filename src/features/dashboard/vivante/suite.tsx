"use client";

import Link from "next/link";

import {
  formatDuration,
  formatWeekdayLong,
  formatWeekdayShort,
  timeOf,
} from "@/features/agenda/client/dates";
import { cn } from "@/lib/cn";

import {
  positionOf,
  type TodayModel,
  type TodayVisit,
} from "../client/today-model";
import styles from "./suite.module.css";
import { toneAt, type DayTones } from "./tones";

const MINUTE = 60_000;

/** What is left free between two visits, or the pause she keeps there. */
export function gapBefore(model: TodayModel, index: number) {
  const { visits, pauses } = model;
  const visit = visits[index]!;
  const start = Math.max(...visits.slice(0, index).map(({ end }) => end));
  const minutes = Math.round((visit.start - start) / MINUTE);
  if (index === 0 || minutes < 30) return null;
  const pause = pauses.find(
    (one) => one.start < visit.start && one.end > start,
  );
  return pause?.label ?? `${formatDuration(minutes)} libre`;
}

/** The rest of her day under the grains: each visit in the colour of its cluster. */
export function DayList({
  model,
  tones,
  hrefOf,
  stateOf,
  agendaHref,
}: {
  model: TodayModel;
  tones: DayTones;
  hrefOf: (visit: TodayVisit) => React.ComponentProps<typeof Link>["href"];
  stateOf: (visit: TodayVisit) => string;
  agendaHref: React.ComponentProps<typeof Link>["href"];
}) {
  return (
    <section aria-labelledby="journee" className={styles.day}>
      <div className={styles.title}>
        <h1 id="journee" className="font-condensed">
          {model.counts.total
            ? `${model.counts.total} rendez-vous`
            : "Journée libre"}
        </h1>
        <Link href={agendaHref}>Agenda</Link>
      </div>
      {model.visits.length ? (
        <ol aria-label="Rendez-vous du jour">
          {model.visits.map((visit, index) => {
            const { appointment } = visit;
            const gap = gapBefore(model, index);
            const along =
              positionOf(model.span, (visit.start + visit.end) / 2) / 100;
            return (
              <li key={appointment.id} data-state={visit.state}>
                {gap ? <p className={styles.gap}>{gap}</p> : null}
                <Link
                  href={hrefOf(visit)}
                  style={
                    {
                      "--grain":
                        visit.state === "now"
                          ? tones.loud
                          : toneAt(tones, along),
                      // As tall as it is long.
                      "--tall": `${Math.min(132, Math.max(48, appointment.durationMinutes * 0.72))}px`,
                    } as React.CSSProperties
                  }
                >
                  <i aria-hidden="true" />
                  <span className={cn("font-condensed", styles.time)}>
                    {timeOf(appointment.localStartsAt)}
                  </span>
                  <span className={styles.who}>
                    <span className="font-expanded">
                      {appointment.client.displayName}
                    </span>
                    <span>
                      {appointment.service.name} ·{" "}
                      {formatDuration(appointment.durationMinutes)}
                    </span>
                    {/* Across midnight: on its own line, never cut off. */}
                    {visit.startsBefore || visit.endsAfter ? (
                      <b>
                        {visit.startsBefore
                          ? `depuis hier ${timeOf(appointment.localStartsAt)}`
                          : null}
                        {visit.startsBefore && visit.endsAfter ? " · " : null}
                        {visit.endsAfter
                          ? `jusqu’à demain ${timeOf(appointment.localEndsAt)}`
                          : null}
                      </b>
                    ) : null}
                  </span>
                  <span className={styles.state}>{stateOf(visit)}</span>
                </Link>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className={styles.empty}>
          Les rendez-vous pris en ligne ou ajoutés dans l’agenda s’afficheront
          ici.
        </p>
      )}
    </section>
  );
}

/** Her week as seven clusters: how full each day already is. */
export function WeekGrains({
  model,
  tones,
}: {
  model: TodayModel;
  tones: DayTones;
}) {
  const fill = (day: TodayModel["week"][number]) =>
    day.bookableMinutes > 0
      ? Math.min(
          100,
          Math.round((day.bookedMinutes / day.bookableMinutes) * 100),
        )
      : 0;
  return (
    <section aria-labelledby="semaine" className={styles.week}>
      <h2 id="semaine" className="font-condensed">
        {model.weekVisits} cette semaine
      </h2>
      <ul>
        {model.week.map((day, index) => (
          <li
            key={day.date}
            data-today={day.isToday || undefined}
            style={
              {
                "--fill": `${day.closed ? 0 : fill(day)}%`,
                "--grain": day.isToday ? tones.loud : toneAt(tones, index / 6),
              } as React.CSSProperties
            }
          >
            <span className="sr-only">
              {formatWeekdayLong(day.date)} :{" "}
              {day.closed ? "fermé" : `${fill(day)} % réservé`}
              {day.visits ? `, ${day.visits} rendez-vous` : ""}
            </span>
            <span aria-hidden="true" className="font-condensed">
              {day.visits || (day.closed ? "–" : "0")}
            </span>
            <i aria-hidden="true" data-closed={day.closed || undefined} />
            <span aria-hidden="true">
              {formatWeekdayShort(day.date).slice(0, 3)}
            </span>
          </li>
        ))}
      </ul>
      <p>
        {model.counts.online
          ? `${model.counts.online} pris en ligne aujourd’hui, sans un appel.`
          : "La hauteur dit combien de ta journée est déjà réservé."}
      </p>
    </section>
  );
}
