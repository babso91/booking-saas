"use client";

import { useRef, type ReactNode } from "react";

import {
  formatDayMonth,
  formatWeekdayLong,
} from "@/features/agenda/client/dates";
import { cn } from "@/lib/cn";

import type { TodayModel } from "../client/today-model";
import styles from "./ouverture.module.css";
import type { DayTones } from "./tones";
import { along, STEP, useLivingDay } from "./use-living-day";

/**
 * Her day opened in living grains (journee.js): they write the hour and,
 * under it, her visits. She slides along the day to see who is there at any
 * hour. Without WebGL the same page stands, in plain type and bars.
 */
export function LivingOpening({
  model,
  now,
  tones,
  at,
  time,
  onAt,
  said,
  greeting,
  children,
}: {
  model: TodayModel;
  now: number;
  tones: DayTones;
  /** The instant she looks at; null: now. */
  at: number | null;
  /** That instant on her clock, `HH:MM`. */
  time: string | null;
  onAt: (at: number | null) => void;
  /** Who is there at that hour, for the slider. */
  said: string;
  greeting: ReactNode;
  children: ReactNode;
}) {
  const root = useRef<HTMLElement>(null);
  const { span, visits } = model;
  const place = (instant: number) => along(model, instant) * 100;
  const looked = at ?? now;
  const hour = time?.replace(":", ".") ?? "··.··";
  useLivingDay(root, { model, now, at, hour, tones });

  const slide = (event: React.PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const reached = Math.min(
      1,
      Math.max(0, (event.clientX - box.left) / box.width),
    );
    onAt(
      Math.round((span.start + reached * (span.end - span.start)) / STEP) *
        STEP,
    );
  };

  return (
    <section
      ref={root}
      aria-label="Maintenant"
      data-sheet-origin=""
      className={styles.opening}
      style={
        {
          "--signature": tones.field,
          "--on-signature": tones.ink,
          "--main": tones.main,
          "--loud": tones.loud,
        } as React.CSSProperties
      }
    >
      <div className={styles.top}>
        {greeting}
        <p className={styles.date}>
          {formatWeekdayLong(model.date)}{" "}
          {formatDayMonth(model.date).replace(".", "")}
        </p>
      </div>

      <p className={cn("font-condensed", styles.hour)}>
        <span className="sr-only">{time?.replace(":", " h ") ?? ""}</span>
        <span aria-hidden="true">
          {[...hour].map((figure, index) => (
            <span key={index} data-figure="">
              {figure}
            </span>
          ))}
        </span>
      </p>

      <div className={styles.day}>
        <div
          className={styles.band}
          data-band=""
          // Sliding is not selecting the page.
          onMouseDown={(event) => event.preventDefault()}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            slide(event);
          }}
          onPointerMove={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId))
              slide(event);
          }}
        >
          <input
            type="range"
            aria-label="Parcourir ta journée"
            aria-valuetext={`${time?.replace(":", " h ") ?? ""}, ${said}`}
            min={span.start}
            max={span.end}
            step={STEP}
            value={looked}
            onChange={(event) => onAt(event.currentTarget.valueAsNumber)}
          />
          {visits.map((visit) => (
            <i
              key={visit.appointment.id}
              data-state={visit.state}
              style={{
                left: `${place(visit.start)}%`,
                width: `calc(${place(visit.end) - place(visit.start)}% - 3px)`,
                top: `${25 + (50 / visit.lanes) * visit.lane}%`,
                height: `${50 / visit.lanes}%`,
              }}
            />
          ))}
          <b style={{ left: `${place(looked)}%` }} />
        </div>
        <div className={styles.ticks} aria-hidden="true">
          {model.ticks.map((tick, index) => (
            <span
              key={tick.at}
              // On a phone, seven hours at most.
              data-wide={
                index % Math.ceil(model.ticks.length / 7) > 0 || undefined
              }
              style={{ left: `${place(tick.at)}%` }}
            >
              {tick.label}
            </span>
          ))}
        </div>
      </div>

      <div className={styles.words}>{children}</div>
    </section>
  );
}
