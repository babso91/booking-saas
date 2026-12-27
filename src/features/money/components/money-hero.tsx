"use client";

import type { CSSProperties, Ref } from "react";

import { Crystal } from "@/features/appearance/optics/crystal";
import type { StyleId } from "@/features/appearance/palettes";
import { cn } from "@/lib/cn";

import { Amount } from "../amount";
import { euros, type MoneyBook } from "../model";
import { monthOf } from "@/features/dashboard/carnet/folio";
import styles from "./money.module.css";

// The month's total, drawn by her style. One idea in all four: money she has
// is solid, money still to confirm is only sketched, and confirming fills it
// in.

const monthShort = new Intl.DateTimeFormat("fr-FR", {
  month: "short",
  timeZone: "UTC",
});
export const capital = (text: string) => text[0]!.toUpperCase() + text.slice(1);
/** "en décembre", "en août 2025" when it is not this year's. */
const inMonth = ({ month, today }: MoneyBook) =>
  `en ${monthOf(month)}${month.slice(0, 4) === today.slice(0, 4) ? "" : ` ${month.slice(0, 4)}`}`;

type Props = {
  book: MoneyBook;
  look: StyleId;
  /** Where confirmed money lands. */
  total: Ref<HTMLParagraphElement>;
  onMonth: (month: string) => void;
};

export function MoneyHero({ book, look, total, onMonth }: Props) {
  const { currency, received, spent, dueTotal, dueCount } = book;
  const current = book.month.slice(0, 7) === book.today.slice(0, 7);
  const pending = current ? dueTotal : 0;
  const share = received + pending > 0 ? received / (received + pending) : null;
  const label = `Reçu ${inMonth(book)}`;
  const figure = (name: string, value: number) => (
    <div>
      <dt>{name}</dt>
      <dd>
        <Amount value={value} currency={currency} />
      </dd>
    </div>
  );
  const figures = (
    <dl className={styles.figures}>
      {current ? figure("Aujourd’hui", book.todayReceived) : null}
      {look === "carnet" && current && dueCount ? (
        <div data-pending="">
          <dt>À confirmer</dt>
          <dd>
            <Amount value={dueTotal} currency={currency} />
          </dd>
        </div>
      ) : null}
      {figure("Dépensé", spent)}
      <div data-left="">
        <dt>Il te reste</dt>
        <dd>
          <Amount value={received - spent} currency={currency} />
        </dd>
      </div>
    </dl>
  );
  const amount = (
    <p ref={total} className={styles.total}>
      <Amount value={Math.max(received, 0)} currency={currency} />
    </p>
  );
  // Beside the total on a wide screen; on a phone, with the month's lines.
  const months = (
    <Months book={book} look={look} onMonth={onMonth} className={styles.wide} />
  );

  if (look === "ecrin")
    return (
      <section aria-label={label} className={styles.hero}>
        <div className={cn("ecrin-object", styles.medal)}>
          <Crystal kind="card" />
          <Ticks share={share} />
          <div className={styles.medalSays}>
            <h2>{label}</h2>
            {amount}
            {current && dueCount ? (
              <p className={styles.soon}>
                <Amount value={dueTotal} currency={currency} /> à confirmer
              </p>
            ) : null}
          </div>
        </div>
        {figures}
        {months}
      </section>
    );

  if (look === "carnet")
    return (
      <section aria-label={label} className={styles.hero}>
        <h2>{label}</h2>
        {amount}
        {figures}
        {months}
      </section>
    );

  return (
    <section
      aria-label={label}
      className={cn(
        styles.hero,
        look === "studio" && "glass-signature bg-signature text-on-signature",
      )}
    >
      {look === "studio" ? <Crystal kind="solid" /> : null}
      <div className={styles.heroSays}>
        <h2>{label}</h2>
        {amount}
        {look === "classique" && share !== null ? (
          <span aria-hidden="true" className={styles.band}>
            <i style={{ width: `${share * 100}%` }} />
          </span>
        ) : null}
        {figures}
      </div>
      {months}
    </section>
  );
}

const TICKS = 72;
/** The ring of Écrin: engraved marks, gilded once the money is there. */
export function Ticks({ share }: { share: number | null }) {
  return (
    <svg viewBox="-100 -100 200 200" aria-hidden="true">
      {Array.from({ length: TICKS }, (_, index) => (
        <line
          key={index}
          y1={-91}
          y2={index % 6 ? -84 : -80}
          transform={`rotate(${(index * 360) / TICKS})`}
          data-state={
            share === null
              ? undefined
              : (index + 0.5) / TICKS <= share
                ? "in"
                : "soon"
          }
          style={{ transitionDelay: `${index * 6}ms` }}
        />
      ))}
    </svg>
  );
}

export function Months({
  book,
  look,
  onMonth,
  className,
}: {
  book: MoneyBook;
  look: StyleId;
  onMonth: (month: string) => void;
  className?: string;
}) {
  const most = Math.max(
    1,
    ...book.months.map(({ received, spent }, index) =>
      Math.max(
        received + (index === book.months.length - 1 ? book.dueTotal : 0),
        spent,
      ),
    ),
  );
  return (
    <ol
      className={cn(styles.months, className)}
      aria-label="Les six derniers mois"
    >
      {book.months.map(({ month, received, spent }, index) => {
        const soon = index === book.months.length - 1 ? book.dueTotal : 0;
        const part = (value: number) => Math.min(1, Math.max(0, value) / most);
        return (
          <li key={month}>
            <button
              type="button"
              aria-pressed={month === book.month}
              aria-label={`${capital(monthOf(month))} : ${euros(received, book.currency)} reçus, ${euros(spent, book.currency)} dépensés`}
              onClick={() => onMonth(month)}
              style={
                {
                  "--in": part(received),
                  "--soon": part(soon),
                  "--out": part(spent),
                  // A pearl's surface, not its width, says the amount.
                  "--size": Math.sqrt(part(received)),
                } as CSSProperties
              }
            >
              <span aria-hidden="true" className={styles.bar}>
                {look === "ecrin" ? (
                  <i data-in="" />
                ) : (
                  <>
                    {soon ? <i data-soon="" /> : null}
                    <i data-in="" />
                    <i data-out="" />
                  </>
                )}
              </span>
              <span aria-hidden="true">
                {monthShort.format(new Date(month)).replace(".", "")}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
