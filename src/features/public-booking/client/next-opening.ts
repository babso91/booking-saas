import { useEffect, useState } from "react";

import { fetchAvailabilityCalendar } from "./api";
import { addDays } from "./business-time";
import { NO_FILTER, suits, type SlotFilter } from "./slot-filter";
import { choiceIdsOf, type BookingFlow } from "./use-booking-flow";

// Higani point 60: a day or a period without a slot is not a dead end. The
// booking looks for her next real slot after it, through the same public
// read as her calendar (her hours, closures, notice, horizon, the options
// chosen), and offers to go there. Nothing is guessed: no read, no offer.

/** A range read spans at most 31 days (the availability route). */
export const WINDOW_DAYS = 31;
/** How far a search goes (about four months) before saying so. */
export const MAX_WINDOWS = 4;

export type SearchWindow = { from: string; through: string };

/** The ranges to read after `after`, in order, up to her last bookable day. */
export function windowsAfter(
  after: string,
  last: string,
  size = WINDOW_DAYS,
  max = MAX_WINDOWS,
): SearchWindow[] {
  const windows: SearchWindow[] = [];
  let from = addDays(after, 1);
  while (from <= last && windows.length < max) {
    const end = addDays(from, size - 1);
    const through = end < last ? end : last;
    windows.push({ from, through });
    from = addDays(through, 1);
  }
  return windows;
}

export type NextOpening =
  | { status: "searching" }
  | { status: "found"; day: string; localStartsAt: string }
  /** Nothing up to `until`; `horizon`: that is her last bookable day. */
  | { status: "none"; until: string; horizon: boolean }
  | { status: "error" };

/**
 * One search: the first slot after `after` that suits `filter`, read window
 * by window. « none » and « error » are said, never guessed around.
 */
export async function searchNextOpening(
  search: {
    slug: string;
    serviceId: string;
    choices: string[];
    after: string;
    last: string;
    filter: SlotFilter;
  },
  signal: AbortSignal,
): Promise<NextOpening> {
  const windows = windowsAfter(search.after, search.last);
  for (const window of windows) {
    const result = await fetchAvailabilityCalendar(
      search.slug,
      search.serviceId,
      window.from,
      window.through,
      search.choices,
      signal,
    );
    if (signal.aborted || !result.ok) return { status: "error" };
    const first = result.data.days
      .flatMap((day) =>
        day.slots.map((slot) => ({
          day: day.date,
          localStartsAt: slot.localStartsAt,
        })),
      )
      .filter((slot) => suits(search.filter, slot.localStartsAt))
      .sort((a, b) => a.localStartsAt.localeCompare(b.localStartsAt))[0];
    if (first) return { status: "found", ...first };
  }
  const until = windows.at(-1)?.through ?? search.last;
  return { status: "none", until, horizon: until >= search.last };
}

/**
 * Her next slot after `after` for the service and options chosen, or null
 * when there is nothing to look for (no day given, no service).
 */
export function useNextOpening(
  flow: BookingFlow,
  after: string | null,
  { part, days }: SlotFilter = NO_FILTER,
): NextOpening | null {
  const { slug } = flow.business;
  const serviceId = flow.service?.id;
  const choices = flow.service
    ? choiceIdsOf(flow.service, flow.answers).join(",")
    : "";
  const last = flow.days.at(-1);
  const key =
    after && serviceId && last
      ? `${slug}:${serviceId}:${choices}:${after}:${last}:${part}:${days}`
      : null;
  const [read, setRead] = useState<{
    key: string;
    opening: NextOpening;
  } | null>(null);

  useEffect(() => {
    if (!key || !after || !serviceId || !last) return;
    const controller = new AbortController();
    const settle = (opening: NextOpening) => {
      if (!controller.signal.aborted) setRead({ key, opening });
    };
    void searchNextOpening(
      {
        slug,
        serviceId,
        choices: choices ? choices.split(",") : [],
        after,
        last,
        filter: { part, days },
      },
      controller.signal,
    ).then(settle);
    return () => controller.abort();
  }, [key, after, last, slug, serviceId, choices, part, days]);

  if (!key) return null;
  return read?.key === key ? read.opening : { status: "searching" };
}
