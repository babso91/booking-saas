"use client";

import { useState } from "react";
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
  const { days } = visibleRange("week", anchor);
  const [positions] = useState<SelectionPositions>(() => new Map());
  return (
    <div
      role="group"
      aria-label="Jours de la semaine"
      className="agenda-days"
      data-agenda-days={style}
    >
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
            {date === anchor && <DayIndicator positions={positions} />}
            <span className="agenda-day-name">{weekday}</span>{" "}
            <span className="agenda-day-number">{number}</span>
          </button>
        );
      })}
    </div>
  );
}

function DayIndicator({ positions }: { positions: SelectionPositions }) {
  const ref = useSelectionIndicator(
    positions,
    "days",
    "x",
    "agenda-day-indicator",
  );
  return <span ref={ref} aria-hidden="true" className="agenda-day-indicator" />;
}
