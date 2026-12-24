import type { CSSProperties, PointerEvent, Ref } from "react";
import { useId, useRef } from "react";

import { euros } from "../model";
import styles from "./split.module.css";

const STEP = 5;

/**
 * What is kept and what goes back, on one bar: solid what stays, only
 * sketched what leaves, as everywhere in « Ton argent ».
 */
export function Split({
  legend,
  hint,
  percent,
  cents,
  currency,
  error,
  onChange,
  inputRef,
}: {
  legend: string;
  hint: string;
  /** Kept; null until chosen. */
  percent: number | null;
  /** The sum shared; null: shares only. */
  cents: number | null;
  currency: string;
  error?: string;
  onChange: (percent: number) => void;
  inputRef?: Ref<HTMLInputElement>;
}) {
  const id = useId();
  const from = useRef<number | null>(null);
  const kept = percent ?? 50;
  const keptCents =
    cents === null || percent === null
      ? null
      : Math.round((cents * percent) / 100);
  const side = (share: number, money: number | null) =>
    percent === null
      ? "?"
      : money === null
        ? `${share} %`
        : euros(money, currency);
  const keep = side(kept, keptCents);
  const back = side(100 - kept, keptCents === null ? null : cents! - keptCents);
  function slide(event: PointerEvent<HTMLElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const at = (event.clientX - box.left) / box.width;
    onChange(Math.min(100, Math.max(0, Math.round((at * 100) / STEP) * STEP)));
  }
  return (
    <div className={styles.split}>
      <p id={`${id}-legend`} className={styles.legend}>
        {legend}
      </p>
      <p id={`${id}-hint`} className={styles.hint}>
        {hint}
      </p>
      <div aria-hidden="true" className={styles.sides}>
        <span>
          Tu gardes <b>{keep}</b>
        </span>
        <span>
          Tu rends <b>{back}</b>
        </span>
      </div>
      <div
        className={styles.bar}
        style={{ "--kept": `${kept}%` } as CSSProperties}
        data-unset={percent === null || undefined}
        data-error={error ? "" : undefined}
        // Sliding is not selecting the page.
        onMouseDown={(event) => event.preventDefault()}
        onPointerDown={(event) => {
          from.current = event.clientX;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        // Not on the first touch: she may only be scrolling the sheet.
        onPointerMove={(event) => {
          if (
            from.current === null ||
            Math.abs(event.clientX - from.current) < 4
          )
            return;
          from.current = Infinity;
          slide(event);
        }}
        onPointerUp={(event) => {
          if (from.current !== null) slide(event);
          from.current = null;
        }}
        onPointerCancel={() => {
          from.current = null;
        }}
      >
        <i />
        <input
          ref={inputRef}
          type="range"
          min={0}
          max={100}
          step={STEP}
          value={kept}
          aria-labelledby={`${id}-legend`}
          aria-describedby={error ? `${id}-error` : `${id}-hint`}
          aria-invalid={error ? true : undefined}
          aria-valuetext={
            percent === null
              ? "Pas encore choisi"
              : `Tu gardes ${keep}, tu rends ${back}`
          }
          onChange={(event) => onChange(event.target.valueAsNumber)}
        />
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
