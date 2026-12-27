"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { ChevronRightIcon } from "@/components/ui/icons";
import { cascade } from "@/components/ui/motion";
import { callAction } from "@/features/auth/client/call-action";
import { listCalendarConflictsAction } from "@/features/calendar/actions/calendar";
import type { ConnectedCalendarDto } from "@/features/calendar/data/connection";

import {
  civil,
  CONFLICT_HORIZON_MS,
  eventHours,
  overlapsOf,
  type Overlap,
} from "../client/conflicts";

/** What the strip shows around the appointment, on each side. */
const MARGIN_MS = 45 * 60_000;

/** Read after the page: « Regarder » (the agenda's line) lands here itself. */
const arrive = (section: HTMLElement | null) => {
  if (window.location.hash === "#chevauchements") section?.scrollIntoView();
};

/**
 * The appointments to come that a Google event overlaps: an event added to
 * Google after the booking. Higani only tells: it neither moves nor cancels.
 * Read again each time the calendars are (`calendars` is a new array then).
 */
export function CalendarConflicts({
  calendars,
  timeZone,
  synced,
}: {
  calendars: ConnectedCalendarDto[];
  timeZone: string;
  /** She just asked for a sync: "none" is then an answer worth giving. */
  synced: boolean;
}) {
  const [overlaps, setOverlaps] = useState<Overlap[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    const from = Date.now();
    void callAction(() =>
      listCalendarConflictsAction({
        from: new Date(from).toISOString(),
        to: new Date(from + CONFLICT_HORIZON_MS).toISOString(),
      }),
    ).then((result) => {
      if (!current) return;
      setFailed(!result.ok);
      if (result.ok) setOverlaps(overlapsOf(result.data));
    });
    return () => {
      current = false;
    };
  }, [calendars]);

  if (failed)
    return (
      <p role="status" className="px-1 text-[14px] text-ink-muted">
        Impossible de vérifier si un rendez-vous chevauche ton agenda Google.
        Recharge la page pour réessayer.
      </p>
    );
  if (!overlaps?.length)
    return synced && overlaps ? (
      <p role="status" className="px-1 text-[14px] text-ink-soft">
        Aucun rendez-vous à venir ne chevauche ton agenda Google.
      </p>
    ) : null;

  const names = new Map(calendars.map((item) => [item.id, item.name]));
  return (
    <section
      ref={arrive}
      id="chevauchements"
      aria-labelledby="chevauchements-titre"
      className="flex scroll-mt-6 animate-rise flex-col gap-3 rounded-3xl border border-line bg-paper-raised p-5 sm:p-6"
    >
      <p className="text-[12px] font-semibold tracking-[0.08em] text-warning-strong uppercase">
        À vérifier
      </p>
      <h2
        id="chevauchements-titre"
        className="font-display text-[24px] leading-tight text-balance text-ink sm:text-[26px]"
      >
        {overlaps.length > 1
          ? `${overlaps.length} rendez-vous chevauchent ton agenda Google`
          : "Un rendez-vous chevauche ton agenda Google"}
      </h2>
      <p className="text-[15px] text-ink-soft">
        Un événement a été ajouté dans Google après la réservation. Higani ne
        déplace et n’annule rien à ta place.
      </p>
      <ul className="flex flex-col divide-y divide-line">
        {overlaps.map((overlap, index) => (
          <li
            key={overlap.appointmentId}
            className="motion-safe:animate-message"
            style={cascade(index)}
          >
            <OverlapRow overlap={overlap} names={names} timeZone={timeZone} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function OverlapRow({
  overlap,
  names,
  timeZone,
}: {
  overlap: Overlap;
  names: Map<string, string>;
  timeZone: string;
}) {
  const start = civil(overlap.startsAt, timeZone);
  const end = civil(overlap.endsAt, timeZone);
  const from = Date.parse(overlap.startsAt) - MARGIN_MS;
  const span = Date.parse(overlap.endsAt) + MARGIN_MS - from;
  const place = (startsAt: string, endsAt: string) => {
    const at = (value: string) =>
      Math.min(100, Math.max(0, ((Date.parse(value) - from) / span) * 100));
    return { left: `${at(startsAt)}%`, right: `${100 - at(endsAt)}%` };
  };
  return (
    <Link
      href={`/app?date=${start.date}&rdv=${overlap.appointmentId}`}
      className="group flex items-center gap-3 py-4"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-2.5">
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="text-[16px] font-semibold text-ink first-letter:uppercase">
            {new Intl.DateTimeFormat("fr-FR", {
              weekday: "long",
              day: "numeric",
              month: "long",
              timeZone,
            }).format(new Date(overlap.startsAt))}
          </span>
          <span className="text-[15px] text-ink tabular-nums">
            {start.time} – {end.time}
          </span>
        </span>
        {/* Her appointment, and what Google puts over it, on one hour line. */}
        <span
          aria-hidden="true"
          className="relative block h-5 overflow-hidden rounded-md bg-sand"
        >
          <span
            className="absolute top-0 h-2.5 rounded-sm bg-ink"
            style={place(overlap.startsAt, overlap.endsAt)}
          />
          {overlap.events.map((event, index) => (
            <span
              key={index}
              className="absolute bottom-0 h-2 rounded-sm bg-accent"
              style={place(event.startsAt, event.endsAt)}
            />
          ))}
        </span>
        {overlap.events.map((event, index) => (
          <span key={index} className="text-[14px] text-ink-soft">
            Google : {eventHours(event, start.date, timeZone)}
            {names.has(event.calendarId)
              ? ` · ${names.get(event.calendarId)}`
              : ""}
          </span>
        ))}
        <span className="sr-only">Ouvrir ce rendez-vous</span>
      </span>
      <ChevronRightIcon
        size={18}
        className="shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5"
      />
    </Link>
  );
}
