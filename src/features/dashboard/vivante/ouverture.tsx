"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import {
  formatDayMonth,
  formatWeekdayLong,
} from "@/features/agenda/client/dates";
import type {
  LivingDay,
  LivingEngine,
} from "@/features/experience/living/engine";
import { cn } from "@/lib/cn";

import { positionOf, type TodayModel } from "../client/today-model";
import styles from "./ouverture.module.css";
import type { DayTones } from "./tones";

const STEP = 5 * 60_000;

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
  const [engine, setEngine] = useState<LivingEngine | null>(null);
  const { span, visits } = model;
  const place = (instant: number) =>
    Math.min(100, Math.max(0, positionOf(span, instant)));
  const looked = at ?? now;
  const hour = time?.replace(":", ".") ?? "··.··";

  useEffect(() => {
    const page = root.current;
    if (!page) return;
    // One canvas a life: a freed WebGL context never comes back.
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    page.prepend(canvas);
    let stopped = false;
    let made: LivingEngine | null = null;
    const seen = new IntersectionObserver(([entry]) =>
      // Out of sight nothing is drawn; untouched, it rests: she keeps this open all day.
      made?.rest(entry?.isIntersecting ? 45 : 0),
    );
    void import("@/features/experience/living/engine")
      .then(({ createEngine }) => {
        if (stopped) return;
        made = createEngine(canvas, page);
        seen.observe(page);
        setEngine(made);
      })
      // Out of reach: her day stands without it.
      .catch((error: unknown) => console.error(error));
    return () => {
      stopped = true;
      seen.disconnect();
      made?.destroy();
      canvas.remove();
      setEngine(null);
    };
  }, []);

  const day: LivingDay = {
    now: place(now) / 100,
    at: place(looked) / 100,
    hour,
    visits: visits.map((visit) => ({
      a: place(visit.start) / 100,
      b: place(visit.end) / 100,
      lane: visit.lane,
      lanes: visit.lanes,
      state: visit.state,
    })),
  };
  // As text: the same day never moves a grain.
  const told = JSON.stringify(day);
  const latest = useRef(told);
  useEffect(() => {
    latest.current = told;
    engine?.moment("day", JSON.parse(told) as LivingDay);
  }, [engine, told]);

  const dress = JSON.stringify(tones);
  useEffect(() => {
    if (!engine) return;
    let stale = false;
    void Promise.all([
      import("./journee"),
      // Drawn with her figures, not with the ones that wait for them.
      document.fonts.ready,
    ]).then(
      ([world]) => {
        if (stale) return;
        engine.use(world.default, {
          name: "",
          sign: {},
          pick: {},
          colour: JSON.parse(dress) as DayTones,
          face: {
            family: "",
            weight: 900,
            upper: false,
            track: 0,
            lead: 1,
            scale: 1,
          },
        });
        engine.moment("day", JSON.parse(latest.current) as LivingDay);
      },
      (error) => console.error(error),
    );
    return () => {
      stale = true;
    };
  }, [engine, dress]);

  const slide = (event: React.PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const along = Math.min(
      1,
      Math.max(0, (event.clientX - box.left) / box.width),
    );
    onAt(
      Math.round((span.start + along * (span.end - span.start)) / STEP) * STEP,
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
