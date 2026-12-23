import type { ReactNode } from "react";
import type { TodayModel } from "../client/today-model";

export function DayBrief({
  model,
  firstName,
  children,
  showNext = false,
  className = "",
}: {
  model: TodayModel;
  firstName?: string;
  children?: ReactNode;
  showNext?: boolean;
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
  const greeting = greetingOf(model);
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
      {fill !== null && (
        <p className="mt-1 text-xs text-ink-soft">
          {fill} % du temps disponible réservé
        </p>
      )}
    </section>
  );
}

export const greetingOf = ({ nowTime }: TodayModel) =>
  nowTime && nowTime < "18:00" && nowTime >= "05:00" ? "Bonjour" : "Bonsoir";
