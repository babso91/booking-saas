"use client";

import { Crystal } from "@/features/appearance/optics/crystal";
import { useFinish } from "@/features/appearance/components/finish-provider";
import { addDaysToLocalDate } from "@/lib/time/local-date";
import { useLayoutEffect, useRef, useState } from "react";
import {
  dayNumber,
  formatFullDate,
  formatWeekdayShort,
  visibleRange,
} from "../client/dates";
import {
  useSelectionIndicator,
  type SelectionPositions,
} from "@/features/dashboard/room-indicator-motion";
import type { StyleId } from "@/features/appearance/palettes";

export function AgendaDayStrip({
  anchor,
  today,
  style,
  onSelect,
}: {
  anchor: string;
  today: string | null;
  style: StyleId;
  onSelect: (date: string) => void;
}) {
  const rolling = useFinish().finish.dateNavigation === "reel";
  const dragging = useRef(false);
  const rail = useRef<HTMLDivElement>(null);
  const radius = 14;
  const days = rolling
    ? Array.from({ length: 2 * radius + 1 }, (_, i) =>
        addDaysToLocalDate(anchor, i - radius),
      )
    : visibleRange("week", anchor).days;
  useLayoutEffect(() => {
    const row = rail.current;
    if (!rolling || !row) return;
    const align = () => {
      const current = row.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (current)
        row.scrollLeft =
          row.scrollLeft +
          current.getBoundingClientRect().left -
          row.getBoundingClientRect().left +
          (current.getBoundingClientRect().width - row.clientWidth) / 2;
    };
    dragging.current = false;
    align();
    const resize =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(align);
    resize?.observe(row);
    return () => resize?.disconnect();
  }, [rolling, anchor]);
  const [positions] = useState<SelectionPositions>(() => new Map());
  return (
    <div
      ref={rail}
      onPointerDown={() => {
        dragging.current = true;
      }}
      onWheel={() => {
        dragging.current = true;
      }}
      onScrollEnd={(e) => {
        if (!rolling || !dragging.current) return;
        dragging.current = false;
        const row = e.currentTarget;
        const width = row
          .querySelector("button")
          ?.getBoundingClientRect().width;
        if (!width) return;
        const next = days[Math.round(row.scrollLeft / width)];
        if (next && next !== anchor) onSelect(next);
      }}
      data-rolling={rolling ? "" : undefined}
      style={
        rolling
          ? ({ "--agenda-radius": radius } as React.CSSProperties)
          : undefined
      }
      role="group"
      aria-label={rolling ? "Jours de l’agenda" : "Jours de la semaine"}
      className="agenda-days"
      data-agenda-days={style}
    >
      <DayIndicator positions={positions} column={days.indexOf(anchor) + 1} />
      {days.map((date) => {
        const weekday = formatWeekdayShort(date).slice(0, 3);
        const number = dayNumber(date);
        return (
          <button
            type="button"
            key={date}
            aria-label={`${weekday} ${number}, ${formatFullDate(date)}`}
            aria-pressed={date === anchor}
            data-today={date === today ? "" : undefined}
            onClick={() => onSelect(date)}
          >
            <span className="agenda-day-name">{weekday}</span>{" "}
            <span className="agenda-day-number">{number}</span>
          </button>
        );
      })}
    </div>
  );
}

function DayIndicator({
  positions,
  column,
}: {
  positions: SelectionPositions;
  column: number;
}) {
  const ref = useSelectionIndicator(
    positions,
    "days",
    "x",
    "agenda-day-indicator",
    column,
  );
  return (
    <span ref={ref} aria-hidden="true" className="agenda-day-indicator">
      <Crystal kind="lens" />
    </span>
  );
}
