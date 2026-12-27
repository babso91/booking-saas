"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import type { AgendaDto } from "@/features/agenda/data/agenda";

import { todayModel } from "./client/today-model";

// Re-renders every 30 s so "now" stays true.
function subscribeClock(callback: () => void) {
  const timer = window.setInterval(callback, 30_000);
  return () => window.clearInterval(timer);
}
const clockNow = () => Math.floor(Date.now() / 30_000) * 30_000;

// The agenda read again every 5 minutes and when she comes back to the tab:
// a booking made meanwhile is not missed.
const REFRESH_MS = 5 * 60_000;

export type TodayProps = {
  firstName?: string;
  /** The agenda around today (its week), as the agenda reads it. */
  agenda: AgendaDto;
  /** Today: the business's civil date, from PostgreSQL. */
  date: string;
  /** PostgreSQL's instant when the page was read (first render). */
  serverNow: number;
  /** A fixed instant, for previews: the clock is not consulted. */
  frozenNow?: number;
  /** Her day's money line; absent for a teammate, or when unread. */
  money?: ReactNode;
};

/** Her day as it stands now, in every style: ticking, and read again. */
export function useToday({ agenda, date, serverNow, frozenNow }: TodayProps) {
  const router = useRouter();
  const ticking = useSyncExternalStore(
    subscribeClock,
    clockNow,
    () => serverNow,
  );
  const now = frozenNow ?? ticking;
  const model = useMemo(
    () => todayModel(agenda, date, now),
    [agenda, date, now],
  );

  // Past midnight in her time zone: today is another day; read it again.
  const rolledOver = model.nowTime === null && now > model.span.start;
  useEffect(() => {
    if (rolledOver && frozenNow === undefined) router.refresh();
  }, [rolledOver, frozenNow, router]);

  useEffect(() => {
    if (frozenNow !== undefined) return;
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = window.setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [frozenNow, router]);

  return { now, model };
}
