"use client";

import { useEffect, useRef, useState } from "react";

import styles from "./door.module.css";

/** After five wrong passwords, in seconds: the server's first pause. */
export const PAUSE = 30;

/** « 42 s », then « 2 min 05 ». */
const spoken = (seconds: number) =>
  seconds < 60
    ? `${seconds} s`
    : `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, "0")}`;

/**
 * The whole page, dark: she breathes, then tries again. It only shows the wait:
 * the server is the one that holds it. A long one can be left, for another
 * address or a forgotten password.
 */
export function Pause({
  seconds,
  onEnd,
}: {
  seconds: number;
  onEnd: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const end = useRef(onEnd);
  const [left, setLeft] = useState(seconds);

  useEffect(() => {
    end.current = onEnd;
  });
  useEffect(() => {
    // Over everything, the form out of reach. Read from the clock: a phone
    // put away in the meantime has waited too.
    dialog.current!.showModal?.();
    const until = Date.now() + seconds * 1000;
    const timer = window.setInterval(() => {
      const now = Math.ceil((until - Date.now()) / 1000);
      setLeft(Math.max(0, now));
      if (now > 0) return;
      window.clearInterval(timer);
      // Closed first: while it is open, nothing behind it takes the cursor.
      dialog.current?.close?.();
      end.current();
    }, 250);
    return () => window.clearInterval(timer);
  }, [seconds]);

  return (
    <dialog
      ref={dialog}
      className={styles.pause}
      aria-labelledby="pause-title"
      aria-describedby="pause-text"
      onCancel={(event) => event.preventDefault()}
    >
      <h2 id="pause-title">
        Bon, vas-y<span className="sr-only">, peace</span>…
      </h2>
      <div>
        <p id="pause-text">
          <em>Essaie une prochaine fois.</em>
          Trop de tentatives, fais une pause.
        </p>
        <p className={styles.left} role="timer">
          Tu pourras réessayer dans <b>{spoken(left)}</b>
        </p>
        {seconds > PAUSE ? (
          <button
            type="button"
            className={styles.leave}
            onClick={() => {
              dialog.current?.close?.();
              onEnd();
            }}
          >
            Revenir au formulaire
          </button>
        ) : null}
      </div>
    </dialog>
  );
}
