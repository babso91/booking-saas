"use client";

import { useEffect, useRef, useState } from "react";

import styles from "./door.module.css";

/** How long the door stays shut after the last wrong password, in seconds. */
export const PAUSE = 30;

/**
 * The whole page, dark: she breathes, then tries again. A game and a breather,
 * not a protection: what guards an account is on the server.
 */
export function Pause({ onEnd }: { onEnd: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const end = useRef(onEnd);
  const [left, setLeft] = useState(PAUSE);

  useEffect(() => {
    end.current = onEnd;
  });
  useEffect(() => {
    // Over everything, the form out of reach. Read from the clock: a phone
    // put away in the meantime has waited too.
    dialog.current!.showModal?.();
    const until = Date.now() + PAUSE * 1000;
    const timer = window.setInterval(() => {
      const seconds = Math.ceil((until - Date.now()) / 1000);
      setLeft(Math.max(0, seconds));
      if (seconds > 0) return;
      window.clearInterval(timer);
      // Closed first: while it is open, nothing behind it takes the cursor.
      dialog.current?.close?.();
      end.current();
    }, 250);
    return () => window.clearInterval(timer);
  }, []);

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
          Tu pourras réessayer dans <b>{left} s</b>
        </p>
      </div>
    </dialog>
  );
}
