"use client";

import { useEffect, useId, useRef, useState } from "react";

import { cn } from "@/lib/cn";

import { addDays } from "../client/business-time";
import { searchNextOpening } from "../client/next-opening";
import {
  dayKinds,
  dayParts,
  filterLabel,
  NO_FILTER,
  type SlotFilter,
} from "../client/slot-filter";
import { choiceIdsOf, type BookingFlow } from "../client/use-booking-flow";
import { linkAction } from "./booking-parts";

const button =
  "min-h-11 cursor-pointer rounded-xl border px-3.5 text-[14.5px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

/**
 * Higani point 61: her next slot in one tap, and the times that suit her
 * (time of day, week or weekend), folded until she wants them. Once chosen
 * they stay said on the button, so a missing time is never a mystery.
 */
export function SlotFilters({
  flow,
  filter,
  onFilter,
  onGo,
}: {
  flow: BookingFlow;
  filter: SlotFilter;
  onFilter: (next: SlotFilter) => void;
  /** Show that day (the step decides how). */
  onGo: (day: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [seeking, setSeeking] = useState(false);
  const [said, setSaid] = useState("");
  const search = useRef<AbortController>(null);
  const id = useId();
  const chosen = filterLabel(filter);

  useEffect(() => () => search.current?.abort(), []);

  function choose(next: SlotFilter) {
    search.current?.abort();
    setSeeking(false);
    setSaid("");
    onFilter(next);
  }

  async function goToNext() {
    const { service, days, business } = flow;
    if (!service || !days[0]) return;
    search.current?.abort();
    const controller = new AbortController();
    search.current = controller;
    setSeeking(true);
    setSaid("");
    const opening = await searchNextOpening(
      {
        slug: business.slug,
        serviceId: service.id,
        choices: choiceIdsOf(service, flow.answers),
        after: addDays(days[0], -1),
        last: days.at(-1)!,
        filter,
      },
      controller.signal,
    );
    if (controller.signal.aborted) return;
    setSeeking(false);
    if (opening.status === "found") {
      setOpen(false);
      onGo(opening.day);
    } else
      setSaid(
        opening.status === "error"
          ? "Le prochain créneau n’a pas pu être cherché. Réessayez."
          : chosen
            ? "Aucun créneau en ligne pour ces choix."
            : "Aucun créneau en ligne pour le moment.",
      );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={goToNext}
          aria-busy={seeking || undefined}
          className={cn(
            button,
            "border-line text-ink hover:border-line-strong",
          )}
        >
          {seeking ? "Recherche…" : "Prochain créneau"}
        </button>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className={cn(
            button,
            chosen
              ? "border-ink bg-sand text-ink"
              : "border-line text-ink hover:border-line-strong",
          )}
        >
          {chosen ? `Filtres : ${chosen}` : "Filtrer"}
        </button>
        {chosen ? (
          <button
            type="button"
            className={cn(linkAction, "min-h-11")}
            onClick={() => choose(NO_FILTER)}
          >
            Tout afficher
          </button>
        ) : null}
      </div>
      <p role="status" className="text-[14px] text-ink-soft empty:hidden">
        {said}
      </p>
      <div
        id={id}
        hidden={!open}
        className="flex flex-col gap-2 motion-safe:animate-message"
      >
        <div
          role="group"
          aria-label="Moment de la journée"
          className="flex flex-wrap gap-2"
        >
          {dayParts.map(({ id: part, label }) => (
            <Choice
              key={part}
              label={label}
              pressed={filter.part === part}
              onClick={() =>
                choose({ ...filter, part: filter.part === part ? null : part })
              }
            />
          ))}
        </div>
        <div role="group" aria-label="Jours" className="flex flex-wrap gap-2">
          {dayKinds.map(({ id: days, label }) => (
            <Choice
              key={days}
              label={label}
              pressed={filter.days === days}
              onClick={() =>
                choose({ ...filter, days: filter.days === days ? null : days })
              }
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function Choice({
  label,
  pressed,
  onClick,
}: {
  label: string;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        button,
        pressed
          ? "border-ink bg-ink text-paper-raised"
          : "border-line text-ink hover:border-line-strong",
      )}
    >
      {label}
    </button>
  );
}
