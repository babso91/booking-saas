"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  CheckIcon,
  EyeIcon,
  EyeOffIcon,
  PlusIcon,
} from "@/components/ui/icons";
import { Notice } from "@/components/ui/notice";
import {
  dateOf,
  formatDayMonth,
  formatFullDate,
  formatWeekdayLong,
  timeOf,
} from "@/features/agenda/client/dates";
import { TextAction } from "@/features/agenda/components/agenda-error";
import { useDashboardStyle } from "@/features/appearance/components/appearance-provider";
import {
  callAction,
  type UiError,
  type UiResult,
} from "@/features/auth/client/call-action";
import { describeError } from "@/features/auth/client/error-copy";
import { civilDate } from "@/features/client-hub/client/format";
import type { OnlineMoney } from "@/features/client-payments/contracts";
import { monthOf } from "@/features/dashboard/carnet/folio";
import { canMove } from "@/features/dashboard/route-continuity";
import {
  parsePriceCents,
  priceInput,
} from "@/features/services/client/service-form";

import { Amount, useHiddenMoney } from "../amount";
import {
  byDay,
  counts,
  euros,
  givenBy,
  lineDetail,
  lineTitle,
  methodLabels,
  receivedMethods,
  type DueVisit,
  type FeeVisit,
  type MoneyBook,
  type MoneyLine,
} from "../model";
import { useMoneyActions } from "../money-actions";
import { AddMoney } from "./add-money";
import { capital, MoneyHero, Months } from "./money-hero";
import styles from "./money.module.css";

// "Ton argent": what came in, what is still to confirm, what she spent. A
// follow-up for her, not an accounting document. A confirmed payment leaves
// its line and lands in the total: that is the whole gesture.

type Said = { text: string; undo?: string };
/** A refund Stripe gave up, handed over instead. */
type Given = { item: OnlineMoney; method: "cash" | "transfer" };
type Method = (typeof receivedMethods)[number] | "offered" | "gift_card";

export function MoneyRoom({
  initial,
  refunds: firstRefunds,
  timezone,
  visitId,
}: {
  initial: MoneyBook;
  /** Money paid online on its way back, or stuck; null: unread. */
  refunds: OnlineMoney[] | null;
  timezone: string;
  /** The visit whose payment she came to note. */
  visitId?: string;
}) {
  const look = useDashboardStyle();
  const actions = useMoneyActions();
  const [hidden, toggleHidden] = useHiddenMoney();
  const [book, setBook] = useState(initial);
  const [refunds, setRefunds] = useState(firstRefunds);
  const [opened, setOpened] = useState(visitId ?? null);
  const [gone, setGone] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<UiError | null>(null);
  const [said, setSaid] = useState<Said | null>(() =>
    visitId && !initial.due.some((visit) => visit.appointmentId === visitId)
      ? {
          text: "Ce rendez-vous n’attend aucun paiement : il est déjà noté, ou il date d’avant l’ouverture de cette page.",
        }
      : null,
  );
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<MoneyLine | null>(null);
  const [charging, setCharging] = useState<FeeVisit | null>(null);
  const [giving, setGiving] = useState<Given | null>(null);
  const layer = useRef<HTMLDivElement>(null);
  const total = useRef<HTMLParagraphElement>(null);
  const reads = useRef(0);
  // The same tap sent again after a lost answer is the same request.
  const requests = useRef(new Map<string, string>());

  useEffect(() => {
    if (visitId)
      document
        .getElementById(`due-${visitId}`)
        ?.scrollIntoView({ block: "center" });
  }, [visitId]);

  async function read(month = book.month) {
    const run = (reads.current += 1);
    const result = await callAction(() =>
      actions.getMoneyBookAction({ month }),
    );
    if (run !== reads.current) return;
    if (result.ok) setBook(result.data);
    else setError(result.error);
  }

  async function readRefunds() {
    const result = await callAction(() => actions.getOnlineMoneyAction({}));
    // What was known stays on screen when it cannot be read again.
    if (result.ok) setRefunds(result.data);
  }

  // Left open overnight, "today" would still be yesterday.
  const wake = useEffectEvent(() => {
    if (document.visibilityState !== "visible" || busy) return;
    void read();
    void readRefunds();
  });
  useEffect(() => {
    const onWake = () => wake();
    document.addEventListener("visibilitychange", onWake);
    return () => document.removeEventListener("visibilitychange", onWake);
  }, []);

  /** One change at a time; the list is read again whatever the answer. */
  async function send<T>(key: string, action: () => Promise<UiResult<T>>) {
    if (busy) return null;
    setBusy(key);
    setError(null);
    setSaid(null);
    const result = await action();
    if (!result.ok) {
      setError(result.error);
      if (result.error.code !== "network") await read();
      setBusy(null);
      return null;
    }
    return result;
  }

  async function confirm(
    visit: DueVisit,
    method: Method,
    amount: number,
    from: Element | null,
    day: string,
  ) {
    const settled = method === "offered" || method === "gift_card";
    const key = [visit.appointmentId, visit.due, method, amount, day].join();
    const requestId = requests.current.get(key) ?? crypto.randomUUID();
    requests.current.set(key, requestId);
    const result = await send(visit.appointmentId, () =>
      callAction(() =>
        actions.receiveMoneyAction({
          requestId,
          ...(settled ? { kind: "settled" } : { kind: "received", day }),
          amount,
          method,
          visitId: visit.appointmentId,
          due: visit.due,
        }),
      ),
    );
    if (!result) return;
    requests.current.delete(key);
    const money = euros(amount, book.currency);
    const here = day.slice(0, 7) === book.month.slice(0, 7);
    setOpened(null);
    if (amount >= visit.due) setGone(visit.appointmentId);
    if (!settled && here && !hidden)
      await fly(layer.current, from, total.current, `+${money}`);
    await read();
    setGone(null);
    setBusy(null);
    setSaid({
      text: settled
        ? `Noté : ${methodLabels[method]!.toLowerCase()}. Rien n’est ajouté au total.`
        : `${hidden ? "Paiement noté" : `+${money}`} · ${methodLabels[method]!.toLowerCase()}${day === book.today ? "" : `, compté le ${formatDayMonth(day).replace(".", "")}`}.`,
      undo: result.data,
    });
  }

  async function correct(id: string) {
    const result = await send(id, () =>
      callAction(() => actions.correctMoneyAction({ id })),
    );
    if (!result) return;
    await read();
    setBusy(null);
    setSaid({ text: "Annulé. La ligne reste visible, barrée." });
  }

  async function charge(visit: FeeVisit) {
    const result = await send(visit.appointmentId, () =>
      callAction(() =>
        actions.chargeFeeAction({ visitId: visit.appointmentId }),
      ),
    );
    if (!result) return;
    await read();
    setOpened(null);
    setBusy(null);
    setSaid({
      text: "Demandé à Stripe. La somme rejoindra ton total une fois prélevée.",
    });
  }

  async function markGiven({ item, method }: Given) {
    const result = await send(item.id, () =>
      callAction(() => actions.markRefundGivenAction({ id: item.id, method })),
    );
    // Stripe may have sent it meanwhile: the list says so either way.
    await readRefunds();
    if (!result) return;
    await read();
    setOpened(null);
    setBusy(null);
    setSaid({
      text: `Noté : ${euros(item.refundCents ?? item.amount, book.currency)} rendus ${givenBy(method)}. La somme est retirée de ton total.`,
    });
  }

  async function retryRefund(item: OnlineMoney) {
    const result = await send(item.id, () =>
      callAction(() => actions.retryRefundAction({ id: item.id })),
    );
    await readRefunds();
    if (!result) return;
    setBusy(null);
    setSaid({
      text: "Remboursement relancé. Stripe réessaie dans quelques minutes.",
    });
  }

  async function endExpense(line: MoneyLine, remove: boolean) {
    const result = await send(line.id, () =>
      callAction(() => actions.endExpenseAction({ id: line.id, remove })),
    );
    if (result) {
      await read();
      setBusy(null);
      setSaid({
        text: remove
          ? "Dépense supprimée."
          : `${line.label} ne se répétera plus.`,
      });
    }
    setRemoving(null);
  }

  const openMonth = (next: string) => {
    setSaid(null);
    setError(null);
    void read(next);
  };
  const days = byDay(book.lines);
  const month = monthOf(book.month);
  const copy = error ? describeError(error) : null;

  return (
    <div ref={layer} data-look={look} className={styles.room}>
      <div
        className={styles.scroll}
        tabIndex={0}
        role="region"
        aria-label="Ton argent"
      >
        <div className={styles.page}>
          <header className={styles.head}>
            <h1>Ton argent</h1>
            <button
              type="button"
              onClick={toggleHidden}
              aria-pressed={hidden}
              className={styles.eye}
            >
              {hidden ? <EyeOffIcon /> : <EyeIcon />}
              <span className="sr-only">Masquer les montants</span>
            </button>
            <Button
              size="md"
              icon={<PlusIcon size={20} />}
              onClick={() => setAdding(true)}
              className="max-sm:size-12 max-sm:gap-0 max-sm:rounded-full max-sm:px-0"
            >
              <span className="max-sm:sr-only">Ajouter</span>
            </Button>
          </header>

          <MoneyHero
            book={book}
            look={look}
            total={total}
            onMonth={openMonth}
          />

          <div className={styles.lists}>
            <div aria-live="polite" className="empty:hidden">
              {said ? (
                <p className={styles.said}>
                  <CheckIcon size={18} className="mt-0.5 shrink-0" />
                  <span className="min-w-0 flex-1">
                    {said.text}
                    {said.undo ? (
                      // The big figure may be out of sight, further up.
                      <span className="block">
                        Reçu en {month} :{" "}
                        <b>
                          <Amount
                            value={book.received}
                            currency={book.currency}
                          />
                        </b>
                      </span>
                    ) : null}
                  </span>
                  {said.undo ? (
                    <TextAction onClick={() => void correct(said.undo!)}>
                      Annuler
                    </TextAction>
                  ) : null}
                </p>
              ) : null}
            </div>
            {copy ? (
              <Notice
                tone={error?.code === "network" ? "offline" : "error"}
                title={copy.title}
              >
                {copy.message}
              </Notice>
            ) : null}

            {refunds === null ? (
              <Notice
                tone="warning"
                title="Les remboursements n’ont pas pu être lus"
                action={
                  <TextAction onClick={() => void readRefunds()}>
                    Réessayer
                  </TextAction>
                }
              >
                Le reste de la page est à jour.
              </Notice>
            ) : refunds.length ? (
              <section aria-labelledby="money-refunds" className={styles.list}>
                <h2 id="money-refunds">Remboursements</h2>
                <ul>
                  {[...refunds]
                    // What waits for her comes first.
                    .sort(
                      (a, b) =>
                        Number(b.state === "review") -
                        Number(a.state === "review"),
                    )
                    .map((item) => (
                      <Refund
                        key={item.id}
                        item={item}
                        day={civilDate(item.startsAt, timezone)}
                        currency={book.currency}
                        open={opened === item.id}
                        onToggle={() =>
                          setOpened(opened === item.id ? null : item.id)
                        }
                        busy={busy !== null}
                        onRetry={() => void retryRefund(item)}
                        onGiven={(method) => setGiving({ item, method })}
                      />
                    ))}
                </ul>
              </section>
            ) : null}

            <section aria-labelledby="money-due" className={styles.list}>
              <h2 id="money-due">
                À confirmer
                {book.dueCount ? (
                  <Amount value={book.dueTotal} currency={book.currency} />
                ) : null}
              </h2>
              {book.due.length ? (
                <ul>
                  {book.due.map((visit) => (
                    <Due
                      key={`${visit.appointmentId}:${visit.due}`}
                      visit={visit}
                      today={book.today}
                      currency={book.currency}
                      open={opened === visit.appointmentId}
                      gone={gone === visit.appointmentId}
                      busy={busy !== null}
                      onToggle={() =>
                        setOpened(
                          opened === visit.appointmentId
                            ? null
                            : visit.appointmentId,
                        )
                      }
                      onConfirm={confirm}
                    />
                  ))}
                </ul>
              ) : (
                <p className={styles.empty}>
                  {book.opened === book.today && !book.lines.length
                    ? "Ça commence aujourd’hui. Dès qu’un rendez-vous est terminé, il apparaît ici : tu dis comment tu as été payé, et la somme rejoint ton total."
                    : "Tout est noté. Le prochain rendez-vous terminé apparaîtra ici."}
                </p>
              )}
              {book.dueCount > book.due.length ? (
                <p className={styles.empty}>
                  Les {book.due.length} plus récents sont affichés.
                </p>
              ) : null}
            </section>

            {book.fees.length ? (
              <section aria-labelledby="money-fees" className={styles.list}>
                <h2 id="money-fees">Frais d’absence ou d’annulation</h2>
                <ul>
                  {book.fees.map((visit) => (
                    <Fee
                      key={visit.appointmentId}
                      visit={visit}
                      currency={book.currency}
                      open={opened === visit.appointmentId}
                      busy={busy !== null}
                      onToggle={() =>
                        setOpened(
                          opened === visit.appointmentId
                            ? null
                            : visit.appointmentId,
                        )
                      }
                      onCharge={() => setCharging(visit)}
                    />
                  ))}
                </ul>
              </section>
            ) : null}

            <section aria-labelledby="money-lines" className={styles.list}>
              <h2 id="money-lines">{capital(month)}, jour par jour</h2>
              <Months
                book={book}
                look={look}
                onMonth={openMonth}
                className={styles.narrow}
              />
              {days.length ? (
                days.map(({ day, lines }) => (
                  <section key={day} aria-label={formatFullDate(day)}>
                    <h3>
                      {day === book.today
                        ? "Aujourd’hui"
                        : `${formatWeekdayLong(day)} ${Number(day.slice(8))}`}
                    </h3>
                    <ul>
                      {lines.map((line) => (
                        <Line
                          key={`${line.id}${line.day}${line.kind}`}
                          line={line}
                          currency={book.currency}
                          busy={busy !== null}
                          onCorrect={() => void correct(line.id)}
                          onStop={() => void endExpense(line, false)}
                          onRemove={() => setRemoving(line)}
                        />
                      ))}
                    </ul>
                  </section>
                ))
              ) : (
                <p className={styles.empty}>Rien n’est noté en {month}.</p>
              )}
            </section>

            <p className={styles.legal}>
              Un suivi pour toi, pas un document comptable. Les paiements en
              ligne sont affichés avant les frais de Stripe et de Higani. Un
              paiement noté ne s’efface pas : il s’annule, et sa ligne reste
              visible.
            </p>
          </div>
        </div>
      </div>

      <AddMoney
        key={String(adding)}
        open={adding}
        today={book.today}
        onClose={() => setAdding(false)}
        onAdded={(text) => {
          setAdding(false);
          setSaid({ text });
          setError(null);
          void read();
        }}
      />
      <ConfirmDialog
        open={removing !== null}
        title="Supprimer cette dépense ?"
        description={
          removing?.monthly
            ? "Elle disparaît de tous les mois, même passés. Pour garder les mois passés, arrête-la plutôt."
            : "Elle disparaît de ton suivi."
        }
        confirmLabel="Supprimer"
        tone="danger"
        state={busy ? "loading" : "idle"}
        onCancel={() => setRemoving(null)}
        onConfirm={() => removing && void endExpense(removing, true)}
      />
      <ConfirmDialog
        open={charging !== null}
        title="Prélever ces frais ?"
        description={
          charging
            ? `${euros(charging.amount, book.currency)} seront demandés sur la carte enregistrée${charging.client ? ` de ${charging.client}` : ""}. Tu ne pourras pas annuler la demande ici.`
            : undefined
        }
        confirmLabel="Prélever"
        state={busy ? "loading" : "idle"}
        onCancel={() => setCharging(null)}
        onConfirm={() =>
          charging && void charge(charging).then(() => setCharging(null))
        }
      />
      <ConfirmDialog
        open={giving !== null}
        title={
          giving
            ? `Tu as rendu ${euros(giving.item.refundCents ?? giving.item.amount, book.currency)} ${givenBy(giving.method)} ?`
            : ""
        }
        description="Regarde d’abord dans « Paiement en ligne », « Voir mes paiements », que la somme n’est pas déjà partie : la personne serait remboursée deux fois, et Higani ne le verrait pas. Une fois noté, tu ne pourras pas revenir en arrière."
        confirmLabel="Oui, c’est réglé"
        state={busy ? "loading" : "idle"}
        onCancel={() => setGiving(null)}
        onConfirm={() =>
          giving && void markGiven(giving).then(() => setGiving(null))
        }
      />
    </div>
  );
}

/** "+40 €" leaves its line and lands in the total. */
async function fly(
  layer: HTMLElement | null,
  from: Element | null,
  to: HTMLElement | null,
  text: string,
) {
  if (!layer || !from || !to || !canMove(layer)) return;
  const box = layer.getBoundingClientRect();
  const start = from.getBoundingClientRect();
  const end = to.getBoundingClientRect();
  const token = document.createElement("span");
  token.className = styles.token!;
  token.textContent = text;
  token.setAttribute("aria-hidden", "true");
  layer.append(token);
  const { width, height } = token.getBoundingClientRect();
  const x = start.right - box.left - width;
  const y = start.top + start.height / 2 - box.top - height / 2;
  // Out of sight above: it leaves by the top of the room, toward the total.
  const dx =
    Math.min(end.left + end.width / 3, box.right - width) - box.left - x;
  const dy =
    Math.max(end.top + end.height / 2 - box.top - height / 2, -height) - y;
  await token
    .animate(
      [
        { transform: `translate(${x}px, ${y}px)`, opacity: 0.2 },
        {
          transform: `translate(${x - 6}px, ${y - 14}px) scale(1.12)`,
          opacity: 1,
          offset: 0.22,
          easing: "cubic-bezier(.5,0,.2,1)",
        },
        {
          transform: `translate(${x + dx}px, ${y + dy}px) scale(1.5)`,
          opacity: 0,
        },
      ],
      { duration: 620, easing: "ease-out" },
    )
    .finished.catch(() => undefined);
  token.remove();
}

function Due({
  visit,
  today,
  currency,
  open,
  gone,
  busy,
  onToggle,
  onConfirm,
}: {
  visit: DueVisit;
  today: string;
  currency: string;
  open: boolean;
  gone: boolean;
  busy: boolean;
  onToggle: () => void;
  onConfirm: (
    visit: DueVisit,
    method: Method,
    amount: number,
    from: Element | null,
    day: string,
  ) => void;
}) {
  const [typed, setTyped] = useState(() => priceInput(visit.due));
  const chip = useRef<HTMLSpanElement>(null);
  const amount = parsePriceCents(typed);
  const valid = amount !== null && amount > 0;
  const day = dateOf(visit.startsAt);
  // Noted another day than the visit: only she knows when it came in.
  const [paidOn, setPaidOn] = useState(day === today ? day : null);
  const [unsaid, setUnsaid] = useState(false);
  const days = useRef<HTMLFieldSetElement>(null);
  const id = `due-${visit.appointmentId}`;
  const rest = valid ? visit.due - amount : 0;
  return (
    <li
      id={id}
      data-open={open || undefined}
      data-gone={gone || undefined}
      className={styles.due}
    >
      <div className={styles.fold} data-fold={gone ? "" : undefined}>
        <div>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={`${id}-how`}
            onClick={onToggle}
            className={styles.dueRow}
          >
            <span className={styles.when}>
              <b>{timeOf(visit.startsAt)}</b>
              {day === today
                ? "aujourd’hui"
                : formatDayMonth(day).replace(".", "")}
            </span>
            <span className={styles.who}>
              <b>{visit.client ?? "Rendez-vous"}</b>
              <span>
                {visit.service}
                {visit.deposit > 0 ? (
                  <>
                    {" · "}
                    <Amount value={visit.deposit} currency={currency} /> déjà
                    versés
                  </>
                ) : null}
              </span>
            </span>
            <span ref={chip} className={styles.soonChip}>
              +<Amount value={visit.due} currency={currency} />
            </span>
          </button>
          <div
            className={styles.fold}
            data-fold={open ? undefined : ""}
            id={`${id}-how`}
            inert={!open}
          >
            <div>
              <div className={styles.how}>
                <label>
                  <span>Tu as reçu</span>
                  <input
                    inputMode="decimal"
                    autoComplete="off"
                    value={typed}
                    aria-invalid={!valid || undefined}
                    aria-describedby={`${id}-hint`}
                    onChange={(event) => setTyped(event.target.value)}
                    onFocus={(event) => event.target.select()}
                    size={Math.max(3, typed.length)}
                  />
                  <span aria-hidden="true">€</span>
                </label>
                <p id={`${id}-hint`} aria-live="polite">
                  {!valid
                    ? "Écris un montant, par exemple 40 ou 40,50."
                    : rest > 0
                      ? `Il restera ${euros(rest, currency)} à recevoir.`
                      : rest < 0
                        ? `Dont ${euros(-rest, currency)} en plus du prix.`
                        : paidOn
                          ? "Touche le moyen de paiement : c’est noté."
                          : "Dis quand, puis touche le moyen de paiement."}
                </p>
                {day !== today ? (
                  <fieldset ref={days} className={styles.days}>
                    <legend>Reçu quand ?</legend>
                    {[
                      [today, "Aujourd’hui"],
                      [
                        day,
                        `Au rendez-vous, le ${formatDayMonth(day).replace(".", "")}`,
                      ],
                    ].map(([value, label]) => (
                      <label key={label}>
                        <input
                          type="radio"
                          name={`${id}-day`}
                          checked={paidOn === value}
                          aria-describedby={unsaid ? `${id}-unsaid` : undefined}
                          onChange={() => {
                            setPaidOn(value!);
                            setUnsaid(false);
                          }}
                        />
                        {label}
                      </label>
                    ))}
                    {unsaid ? (
                      <p id={`${id}-unsaid`} role="alert">
                        Dis d’abord quand tu l’as reçu.
                      </p>
                    ) : null}
                  </fieldset>
                ) : null}
                <div className={styles.methods}>
                  {receivedMethods.map((method) => (
                    <button
                      key={method}
                      type="button"
                      disabled={busy || !valid}
                      onClick={() => {
                        if (paidOn)
                          return onConfirm(
                            visit,
                            method,
                            amount!,
                            chip.current,
                            paidOn,
                          );
                        setUnsaid(true);
                        days.current?.querySelector("input")?.focus();
                      }}
                    >
                      {methodLabels[method]}
                    </button>
                  ))}
                </div>
                <div className={styles.others}>
                  {(["offered", "gift_card"] as const).map((method) => (
                    <button
                      key={method}
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        onConfirm(visit, method, visit.due, chip.current, day)
                      }
                    >
                      {method === "offered"
                        ? "C’est offert"
                        : "Réglé par carte cadeau"}
                    </button>
                  ))}
                  <Link
                    href={{
                      pathname: "/app",
                      query: { date: day, rdv: visit.appointmentId },
                    }}
                  >
                    {visit.done ? "Voir le rendez-vous" : "Pas eu lieu ?"}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}

function Line({
  line,
  currency,
  busy,
  onCorrect,
  onStop,
  onRemove,
}: {
  line: MoneyLine;
  currency: string;
  busy: boolean;
  onCorrect: () => void;
  onStop: () => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const out = line.kind === "spent" || line.kind === "returned";
  const off = !counts(line);
  return (
    <li
      data-out={out || undefined}
      data-off={off || undefined}
      data-void={line.corrected || undefined}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={styles.line}
      >
        <span className={styles.who}>
          <b>{lineTitle(line)}</b>
          <span>
            {lineDetail(line)}
            {line.corrected
              ? " · annulé"
              : line.live === false
                ? " · test, non compté"
                : line.kind === "settled"
                  ? " · non compté"
                  : ""}
          </span>
        </span>
        <span className={styles.sum}>
          {out ? "−" : off ? "" : "+"}
          <Amount value={line.amount} currency={currency} />
        </span>
      </button>
      <div
        className={styles.fold}
        data-fold={open ? undefined : ""}
        inert={!open}
      >
        <div>
          <p className={styles.act}>
            {line.kind === "returned" ? (
              line.method === "online" ? (
                "Rendu en ligne : Stripe a remis cette somme sur sa carte. Elle est retirée de ton total ce jour-là."
              ) : (
                `Rendu par toi, ${givenBy(line.method)}. Cette somme est retirée de ton total ce jour-là.`
              )
            ) : line.source === "online" ? (
              "Payé en ligne : cette ligne vient de Stripe et ne se modifie pas ici."
            ) : line.corrected ? (
              "Cette ligne a été annulée. Elle reste visible, sans compter."
            ) : line.source === "spent" ? (
              <>
                {line.monthly && !line.endsOn ? (
                  <TextAction disabled={busy} onClick={onStop}>
                    Arrêter de la répéter
                  </TextAction>
                ) : null}
                <TextAction disabled={busy} onClick={onRemove}>
                  Supprimer
                </TextAction>
              </>
            ) : (
              <TextAction disabled={busy} onClick={onCorrect}>
                Annuler ce paiement
              </TextAction>
            )}
          </p>
        </div>
      </div>
    </li>
  );
}

/** Paid online for a visit that did not take place: on its way back. */
function Refund({
  item,
  day,
  currency,
  open,
  busy,
  onToggle,
  onRetry,
  onGiven,
}: {
  item: OnlineMoney;
  /** The visit's own day. */
  day: string;
  currency: string;
  open: boolean;
  busy: boolean;
  onToggle: () => void;
  /** Stuck only: Stripe is asked once more. */
  onRetry: () => void;
  /** Stuck only: she handed the sum over instead. */
  onGiven: (method: Given["method"]) => void;
}) {
  const how = `refund-${item.id}`;
  const stuck = item.state === "review";
  /** Paid while the slot was going to someone else: there is no visit. */
  const unbooked = item.appointmentId === null;
  const amount = item.refundCents ?? item.amount;
  return (
    <li className={styles.due} data-open={open ? "" : undefined}>
      <button
        type="button"
        className={styles.dueRow}
        aria-expanded={open}
        aria-controls={how}
        onClick={onToggle}
      >
        <span className={styles.when}>
          <b>{formatDayMonth(day).replace(".", "")}</b>
        </span>
        <span className={styles.who}>
          <b>{item.client ?? item.contact ?? "Sans nom"}</b>
          <span data-stuck={stuck || undefined}>
            {stuck
              ? "Bloqué, à toi de voir"
              : item.waiting
                ? "Attend ton solde Stripe"
                : "Part tout seul"}
            {item.live ? "" : " · test"}
          </span>
        </span>
        <span className={styles.soonChip} data-stuck={stuck || undefined}>
          −<Amount value={amount} currency={currency} />
        </span>
      </button>
      <div
        id={how}
        className={styles.fold}
        data-fold={open ? undefined : ""}
        inert={!open}
      >
        <div>
          <div className={styles.how}>
            {unbooked ? (
              <p>
                Le créneau du {formatDayMonth(day)} venait d’être pris : cette
                personne a payé, mais n’a pas de rendez-vous.{" "}
                {item.contact ? (
                  <>
                    Pour lui en proposer un autre :{" "}
                    <a
                      href={
                        item.contact.includes("@")
                          ? `mailto:${item.contact}`
                          : `tel:${item.contact}`
                      }
                    >
                      {item.contact}
                    </a>
                  </>
                ) : null}
              </p>
            ) : null}
            <p>
              {stuck
                ? "Stripe n’a pas pu rendre cette somme. Relance d’abord. Si ça bloque encore, la carte n’est peut-être plus valable : rends la somme autrement, puis dis-le ici."
                : item.waiting
                  ? "Ton solde Stripe est trop bas pour l’instant. Stripe enverra la somme tout seul dès qu’il suffira. Ne la rends surtout pas à la main en attendant : la personne serait remboursée deux fois."
                  : unbooked
                    ? "Tu n’as rien à faire : la somme revient sur sa carte en quelques jours."
                    : "Tu n’as rien à faire : la somme revient sur sa carte en quelques jours. Après une absence, l’argent part au bout de 24 h. Si c’était une erreur, remets le rendez-vous en confirmé avant."}
            </p>
            {stuck ? (
              <div className={styles.methods}>
                <button type="button" disabled={busy} onClick={onRetry}>
                  Relancer
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onGiven("cash")}
                >
                  Rendu en espèces
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onGiven("transfer")}
                >
                  Rendu par virement
                </button>
              </div>
            ) : null}
            <div className={styles.others}>
              {stuck || item.waiting ? (
                <Link href="/app/settings/payments">
                  Mes paiements en ligne
                </Link>
              ) : null}
              {unbooked ? null : (
                <Link
                  href={{
                    pathname: "/app",
                    query: { date: day, rdv: item.appointmentId },
                  }}
                >
                  Voir le rendez-vous
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}

/** A kept card: her client missed the visit, and had agreed to this fee. */
function Fee({
  visit,
  currency,
  open,
  busy,
  onToggle,
  onCharge,
}: {
  visit: FeeVisit;
  currency: string;
  open: boolean;
  busy: boolean;
  onToggle: () => void;
  onCharge: () => void;
}) {
  const how = `fee-${visit.appointmentId}`;
  const amount = euros(visit.amount, currency);
  return (
    <li className={styles.due} data-open={open ? "" : undefined}>
      <button
        type="button"
        className={styles.dueRow}
        aria-expanded={open}
        aria-controls={how}
        onClick={onToggle}
      >
        <span className={styles.when}>
          <b>{timeOf(visit.startsAt)}</b>
          {formatDayMonth(dateOf(visit.startsAt))}
        </span>
        <span className={styles.who}>
          <b>{visit.client ?? "Sans nom"}</b>
          {visit.absent ? "Absence" : "Annulation tardive"}
        </span>
        <span className={styles.soonChip}>
          <Amount value={visit.amount} currency={currency} />
        </span>
      </button>
      <div
        id={how}
        className={styles.fold}
        data-fold={open ? undefined : ""}
        inert={!open}
      >
        <div>
          <div className={styles.how}>
            <p>
              {visit.state === "ask"
                ? `Ces frais ont été acceptés à la réservation. Rien n’est prélevé tant que tu ne le demandes pas.`
                : visit.state === "asked"
                  ? "Demandé à Stripe. La somme rejoindra ton total une fois prélevée."
                  : "On ne sait pas si le paiement est passé. Vérifie dans « Paiement en ligne », « Voir mes paiements », avant de demander la somme autrement."}
            </p>
            {visit.state === "ask" ? (
              <div className={styles.methods}>
                <button type="button" disabled={busy} onClick={onCharge}>
                  Prélever {amount} sur sa carte
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </li>
  );
}
