import Link from "next/link";
import type { ReactNode } from "react";

import { formatDuration } from "@/features/agenda/client/dates";

import { sectionHref } from "../sections";
import type { TodayModel } from "../client/today-model";

export function DayBrief({
  model,
  firstName,
  children,
  showNext = false,
  linkToAgenda = false,
  className = "",
}: {
  model: TodayModel;
  firstName?: string;
  children?: ReactNode;
  showNext?: boolean;
  linkToAgenda?: boolean;
  className?: string;
}) {
  if (!model.nowTime) return null;
  const day = model.week.find((d) => d.isToday);
  const fill =
    day && !day.closed && day.bookableMinutes > 0
      ? Math.min(
          100,
          Math.round((100 * day.bookedMinutes) / day.bookableMinutes),
        )
      : null;
  const { total, left } = model.counts;
  const upcoming = left - model.currents.length;
  const greeting =
    model.nowTime >= "18:00" || model.nowTime < "05:00" ? "Bonsoir" : "Bonjour";
  const summary =
    total === 0
      ? model.closure
        ? "Établissement fermé aujourd’hui."
        : "Aucun rendez-vous prévu aujourd’hui."
      : upcoming > 0
        ? `${total} rendez-vous aujourd’hui, dont ${upcoming} à venir.`
        : model.current
          ? `${total} rendez-vous aujourd’hui. ${model.currents.length} en cours.`
          : `${total} rendez-vous au planning. Aucun autre prévu aujourd’hui.`;

  return (
    <section aria-label="Ta journée en bref" className={className}>
      <p className="font-display text-[clamp(2rem,6.6vw,4rem)] leading-[1.05] break-words text-ink">
        {greeting}
        {firstName ? ` ${firstName}` : ""}.
      </p>
      {children ?? <p className="mt-1 text-sm text-ink-soft">{summary}</p>}
      {showNext && model.next && (
        <p className="mt-1 text-sm text-ink">
          Prochain rendez-vous à{" "}
          {model.next.appointment.localStartsAt.slice(11, 16)} avec{" "}
          {model.next.appointment.client.displayName}.
        </p>
      )}
      {model.nextFreeTime ? (
        <p className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-ink">
          <span>
            Temps libre à {model.nextFreeTime.from} ·{" "}
            {formatDuration(model.nextFreeTime.minutes)}
          </span>
          {linkToAgenda && (
            <>
              <Link
                href={`${sectionHref.agenda}?date=${model.date}`}
                className="text-ink-soft underline underline-offset-4"
              >
                Voir dans l’agenda
              </Link>
              <Link
                href={`${sectionHref.agenda}?date=${model.date}&noter=1&heure=${model.nextFreeTime.from}`}
                className="font-medium text-ink underline underline-offset-4"
              >
                Noter à {model.nextFreeTime.from}
              </Link>
            </>
          )}
        </p>
      ) : day && !day.closed ? (
        <p className="mt-1 text-sm text-ink-soft">
          Plus de temps libre aujourd’hui.
        </p>
      ) : null}
      {fill !== null && (
        <p className="mt-1 text-xs text-ink-soft">
          {fill} % du temps disponible réservé
        </p>
      )}
    </section>
  );
}
