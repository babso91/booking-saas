"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

import type {
  LivingDay,
  LivingEngine,
} from "@/features/experience/living/engine";

import { positionOf, type TodayModel } from "../client/today-model";
import type { DayTones } from "./tones";

/** She travels her day five minutes at a time. */
export const STEP = 5 * 60_000;

// Her day pours in once; coming back to it, it is there already.
let poured = false;

/** Where that instant falls in her day, 0 to 1. */
export const along = ({ span }: TodayModel, instant: number) =>
  Math.min(1, Math.max(0, positionOf(span, instant) / 100));

/**
 * Pours her day in living grains (journee.js) into `root`, which says where
 * they go: its figures, and a line (data-band) or a dial (data-ring). While
 * they show, `root` carries data-matter; without WebGL, or without `tones`,
 * the page stands as it is.
 */
export function useLivingDay(
  root: RefObject<HTMLElement | null>,
  {
    model,
    now,
    at,
    hour = "",
    tones,
    clear = false,
  }: {
    model: TodayModel;
    now: number;
    at: number | null;
    hour?: string;
    tones: DayTones | null;
    /** Laid over what is behind, instead of filling its place. */
    clear?: boolean;
  },
) {
  const [engine, setEngine] = useState<LivingEngine | null>(null);
  const wanted = tones !== null;

  useEffect(() => {
    const page = root.current;
    if (!page || !wanted) return;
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
  }, [root, wanted]);

  const day: LivingDay = {
    now: along(model, now),
    at: along(model, at ?? now),
    hour,
    visits: model.visits.map((visit) => ({
      a: along(model, visit.start),
      b: along(model, visit.end),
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

  const dress = tones && JSON.stringify({ ...tones, clear });
  useEffect(() => {
    if (!engine || !dress) return;
    let stale = false;
    void import("./journee").then(
      (world) => {
        if (stale) return;
        engine.use(world.default, {
          name: "",
          sign: {},
          pick: {},
          colour: JSON.parse(dress) as DayTones,
          settled: poured,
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
        poured = true;
      },
      (error) => console.error(error),
    );
    return () => {
      stale = true;
    };
  }, [engine, dress]);
}
