"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { canMove } from "@/features/dashboard/route-continuity";

import { euros } from "./model";

// A customer is often next to the phone: one tap hides every amount.
// shortcut: remembered on this device only, move to her account if asked.
const KEY = "higani:money-hidden";
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
let fallback = "0";
function read() {
  try {
    return localStorage.getItem(KEY) ?? fallback;
  } catch {
    return fallback;
  }
}
/** Hidden on the server's drawing: her amounts never flash by. */
export function useHiddenMoney() {
  const hidden = useSyncExternalStore(subscribe, read, () => "1") === "1";
  const toggle = () => {
    fallback = hidden ? "0" : "1";
    try {
      localStorage.setItem(KEY, fallback);
    } catch {
      // Private mode: kept until the page closes.
    }
    listeners.forEach((listener) => listener());
  };
  return [hidden, toggle] as const;
}

/** An amount that counts up to its new value, or hides behind dots. */
export function Amount({
  value,
  currency,
  className,
}: {
  value: number;
  currency: string;
  className?: string;
}) {
  const [hidden] = useHiddenMoney();
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const element = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    let frame = 0;
    const began = performance.now();
    const still = !element.current || !canMove(element.current);
    const tick = (now: number) => {
      const part = still ? 1 : Math.min(1, Math.max(0, now - began) / 520);
      from.current = Math.round(
        start + (value - start) * (1 - (1 - part) ** 3),
      );
      // Whole euros while it runs: cents would only flicker.
      setShown(part === 1 ? value : Math.round(from.current / 100) * 100);
      if (part < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return (
    <span ref={element} className={className}>
      {hidden ? (
        <>
          <span aria-hidden="true">•••• €</span>
          <span className="sr-only">montant masqué</span>
        </>
      ) : (
        <>
          <span aria-hidden="true">{euros(shown, currency)}</span>
          <span className="sr-only">{euros(value, currency)}</span>
        </>
      )}
    </span>
  );
}
