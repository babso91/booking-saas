"use client";

import { useRef, useSyncExternalStore } from "react";

import { useDashboardStyle } from "@/features/appearance/components/appearance-provider";
import { useFinish } from "@/features/appearance/components/finish-provider";

import type { TodayModel } from "../client/today-model";
import { instantAt, type Span } from "../ecrin/dial";
import styles from "./cadran.module.css";
import { dialTones } from "./tones";
import { STEP, useLivingDay } from "./use-living-day";

const night = "(prefers-color-scheme: dark)";
const onNight = (callback: () => void) => {
  const media = window.matchMedia(night);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
};

/** The colours of her living dial, from the ones on screen; null when it is engraved. */
export function useDialTones() {
  // Read for its changes: a new look is read again below.
  useDashboardStyle();
  const living = useFinish().finish.opening !== "affiche";
  const seen = useSyncExternalStore(
    onNight,
    // Not a constant: read again once her new look is on the page.
    () => {
      if (!living) return "";
      const look = getComputedStyle(document.documentElement);
      return ["--paper", "--ink", "--accent"]
        .map((name) => look.getPropertyValue(name).trim())
        .join();
    },
    () => "",
  );
  const [paper, ink, accent] = seen.split(",");
  return paper && ink && accent ? dialTones(paper, ink, accent) : null;
}

/** Her visits on Écrin's dial, each a cluster of grains on the ring. */
export function LivingRing({
  model,
  now,
  at,
  tones,
}: {
  model: TodayModel;
  now: number;
  at: number | null;
  tones: ReturnType<typeof useDialTones>;
}) {
  const root = useRef<HTMLSpanElement>(null);
  useLivingDay(root, { model, now, at, tones, clear: true });
  return (
    <span ref={root} aria-hidden="true" className={styles.ring}>
      <span data-ring="" />
    </span>
  );
}

/** The tip of the hand: she takes it and turns her day. */
export function DialHand({
  span,
  at,
  angle,
  said,
  onAt,
}: {
  span: Span;
  at: number;
  angle: number;
  said?: string;
  onAt: (at: number) => void;
}) {
  const last = useRef(angle);
  const turn = (event: React.PointerEvent<HTMLElement>) => {
    // Turned or not, its box keeps the centre of the dial.
    const box = event.currentTarget.parentElement!.getBoundingClientRect();
    const reached =
      (Math.atan2(
        event.clientX - box.left - box.width / 2,
        box.top + box.height / 2 - event.clientY,
      ) *
        180) /
      Math.PI;
    // Across the opening at the bottom, it waits at the end it came from.
    if (Math.abs(reached - last.current) > 180) return;
    last.current = reached;
    onAt(Math.round(instantAt(span, reached) / STEP) * STEP);
  };
  return (
    <span className={styles.hand} style={{ transform: `rotate(${angle}deg)` }}>
      <span
        // Turning is not selecting the page.
        onMouseDown={(event) => event.preventDefault()}
        onPointerDown={(event) => {
          last.current = angle;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId))
            turn(event);
        }}
      >
        <input
          type="range"
          aria-label="Parcourir ta journée"
          aria-valuetext={said}
          min={span.start}
          max={span.end}
          step={STEP}
          value={at}
          onChange={(event) => onAt(event.currentTarget.valueAsNumber)}
        />
      </span>
    </span>
  );
}
