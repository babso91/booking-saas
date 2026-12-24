"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

import { AlertIcon } from "@/components/ui/icons";

// shortcut: « C'est vu » is remembered on this device only, move it to the
// account if a pro complains about seeing it again on another phone.
const KEY = "higani:chevauchements-vus";
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const seen = () => {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
};

/**
 * One line above the agenda: appointments to come that a Google event
 * overlaps. « C'est vu » hides these ones; a new one brings the line back.
 */
export function ConflictBanner({
  appointmentIds,
}: {
  appointmentIds: string[];
}) {
  // null on the server: nothing before her device has spoken.
  const known = useSyncExternalStore<string | null>(
    subscribe,
    seen,
    () => null,
  );
  if (known === null || appointmentIds.every((id) => known.includes(id)))
    return null;
  const count = appointmentIds.length;
  return (
    <div
      role="status"
      className="flex shrink-0 flex-wrap items-center gap-x-3 border-b border-line bg-warning-soft px-4 py-1 text-[14px] text-ink sm:px-6"
    >
      <AlertIcon size={18} className="shrink-0 text-warning-strong" />
      <span className="min-w-0 flex-1 basis-52 py-1.5">
        {count > 1
          ? `${count} rendez-vous chevauchent ton agenda Google.`
          : "Un rendez-vous chevauche ton agenda Google."}
      </span>
      <Link
        href="/app/settings/calendar#chevauchements"
        className="flex min-h-11 items-center font-semibold underline underline-offset-4"
      >
        Regarder
      </Link>
      <button
        type="button"
        onClick={() => {
          try {
            localStorage.setItem(KEY, appointmentIds.join(" "));
          } catch {
            // Private mode: the line stays until the overlap is gone.
          }
          listeners.forEach((listener) => listener());
        }}
        className="min-h-11 cursor-pointer text-ink-soft underline underline-offset-4 hover:text-ink"
      >
        C’est vu
      </button>
    </div>
  );
}
