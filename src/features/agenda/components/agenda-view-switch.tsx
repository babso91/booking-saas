"use client";

import { Crystal } from "@/features/appearance/optics/crystal";
import { useState } from "react";
import {
  useSelectionIndicator,
  type SelectionPositions,
} from "@/features/dashboard/room-indicator-motion";
import type { StyleId } from "@/features/appearance/palettes";
import { cn } from "@/lib/cn";
import type { AgendaView } from "../client/dates";

const labels = { day: "Jour", week: "Semaine", month: "Mois" };

export function AgendaViewSwitch<View extends AgendaView>({
  current,
  options,
  onSelect,
  style = "classique",
  className,
}: {
  current: View;
  options: readonly View[];
  onSelect: (value: View) => void;
  style?: StyleId;
  className?: string;
}) {
  const [positions] = useState<SelectionPositions>(() => new Map());
  return (
    <div
      role="group"
      aria-label="Affichage"
      className={cn("agenda-view-switch", className)}
      data-agenda-switch={style}
    >
      {options.map((option) => (
        <button
          type="button"
          key={option}
          aria-pressed={option === current}
          onClick={() => onSelect(option)}
        >
          {option === current && <ViewIndicator positions={positions} />}
          <span>{labels[option]}</span>
        </button>
      ))}
    </div>
  );
}

function ViewIndicator({ positions }: { positions: SelectionPositions }) {
  const ref = useSelectionIndicator(positions, "views", "x", "pro-agenda-view");
  return (
    <span aria-hidden="true" ref={ref} className="agenda-view-indicator">
      <Crystal kind="lens" />
    </span>
  );
}
