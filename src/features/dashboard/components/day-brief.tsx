import type { ReactNode } from "react";
import type { TodayModel } from "../client/today-model";

export function DayBrief({
  model,
  firstName,
  children,
  className = "",
}: {
  model: TodayModel;
  firstName?: string;
  children?: ReactNode;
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
      {fill !== null && (
        <p className="mt-1 text-xs text-ink-soft">
          {fill} % du temps disponible réservé
        </p>
      )}
    </section>
  );
}

/**
 * A name follows them, and they fit any trade and any gender. No list has
 * seven lines, or each day of the week would always get the same one.
 */
const greetings = {
  morning: (day: string) => [
    "Bonjour",
    "Belle matinée",
    "Salut",
    `Bon ${day}`,
    "Coucou",
    "Bien le bonjour",
    "Hello",
    "Belle journée",
  ],
  afternoon: (day: string) => [
    "Bon après-midi",
    "Salut",
    "Bonjour",
    "Hello",
    `Bon ${day}`,
    "Coucou",
  ],
  evening: () => ["Bonsoir", "Belle soirée", "Coucou", "Douce soirée", "Salut"],
  night: () => ["Bonsoir", "Douce nuit"],
};

/** Another one each day and each part of the day, the same all along it. */
export function greetingOf({ date, nowTime }: TodayModel) {
  if (!nowTime) return "Bonsoir";
  const part =
    nowTime < "05:00" || nowTime >= "23:00"
      ? "night"
      : nowTime < "12:00"
        ? "morning"
        : nowTime < "18:00"
          ? "afternoon"
          : "evening";
  const at = new Date(`${date}T00:00:00Z`);
  const list = greetings[part](
    at.toLocaleDateString("fr-FR", { weekday: "long", timeZone: "UTC" }),
  );
  return list[(at.getTime() / 86_400_000) % list.length]!;
}
