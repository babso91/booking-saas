"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type Ref } from "react";

import { Notice } from "@/components/ui/notice";
import { callAction } from "@/features/auth/client/call-action";
import type { OnlineMoney } from "@/features/client-payments/contracts";

import { formatPrice } from "../client/money";
import { useVisitActions } from "../client/visit-actions";
import { TextAction } from "./agenda-error";

// What was paid online for a visit, and what becomes of it when the visit
// does not take place. The server decides the sums; they are said before.

export type VisitMoney = {
  items: OnlineMoney[];
  /** Nothing can be said yet, or the read failed. */
  state: "reading" | "failed" | "read";
  read: () => void;
};

/** Read with the panel, and again before cancelling: the delay runs. */
export function useVisitMoney(visit: {
  id: string;
  source: string;
}): VisitMoney {
  const { getOnlineMoneyAction } = useVisitActions();
  // Only a visit booked online can have been paid online.
  const possible = visit.source === "public";
  const [items, setItems] = useState<OnlineMoney[]>([]);
  const [state, setState] = useState<VisitMoney["state"]>(
    possible ? "reading" : "read",
  );
  const turn = useRef(0);
  const read = useCallback(async () => {
    if (!possible) return;
    const mine = (turn.current += 1);
    const result = await callAction(() =>
      getOnlineMoneyAction({ appointmentId: visit.id }),
    );
    if (mine !== turn.current) return;
    // shortcut: a card kept is not shown yet, until this screen asks who
    // cancels for it too.
    if (result.ok)
      setItems(result.data.filter((item) => item.state !== "card"));
    setState(result.ok ? "read" : "failed");
  }, [getOnlineMoneyAction, possible, visit.id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set once the server answered.
    void read();
    return () => {
      turn.current += 1;
    };
  }, [read]);
  return { items, state, read: () => void read() };
}

const labels: Record<OnlineMoney["label"], string> = {
  acompte: "acompte",
  arrhes: "arrhes",
  total: "tout le prix",
  balance: "reste du prix",
  fee: "carte enregistrée",
};

/** What the sums still held become, added up. */
export function heldMoney(items: OnlineMoney[]) {
  const held = items.filter((item) => item.state === "held");
  const add = (of: (item: OnlineMoney) => number | null) =>
    held.reduce((sum, item) => sum + (of(item) ?? 0), 0);
  return {
    total: add((item) => item.amount),
    ifCustomer: add((item) => item.refundIfCustomerCancels),
    ifAbsent: add((item) => item.refundIfAbsent),
    arrhes: add((item) => (item.label === "arrhes" ? item.amount : 0)),
  };
}

/** One line per payment, in the visit's own facts. */
export function PaidOnline({
  items,
  currency,
}: {
  items: OnlineMoney[];
  currency: string;
}) {
  const price = (cents: number) => formatPrice(cents, currency);
  return items.map((item) => (
    <span key={item.id} className="block">
      {price(item.amount)}{" "}
      <span className="text-ink-soft">
        · {labels[item.label]}
        {item.live ? "" : " · test"}
      </span>
      {item.state === "held" ? null : (
        <span className="block text-[14px] text-ink-soft">
          {item.state === "refunded" ? (
            `${price(item.refundCents ?? item.amount)} rendus`
          ) : item.state === "refunding" ? (
            `${price(item.refundCents ?? item.amount)} ${item.waiting ? "à rendre par Stripe, dès que ton solde suffit" : "en cours de remboursement"}`
          ) : (
            <Link
              href="/app/money"
              className="font-medium text-danger-strong underline underline-offset-4"
            >
              {price(item.refundCents ?? item.amount)} à rendre toi-même
            </Link>
          )}
        </span>
      )}
    </span>
  ));
}

export type Canceller = "pro" | "client";

/**
 * Asked only when money paid online is at stake: nothing is chosen in
 * advance, the answer decides who keeps it.
 */
export function WhoCancels({
  money,
  clientName,
  currency,
  value,
  onChange,
  missing,
  firstRef,
}: {
  money: VisitMoney;
  clientName: string;
  currency: string;
  value: Canceller | null;
  onChange: (value: Canceller) => void;
  /** Confirmed without an answer. */
  missing: boolean;
  firstRef: Ref<HTMLInputElement>;
}) {
  if (money.state === "reading") return <Reading />;
  const { total, ifCustomer, arrhes } = heldMoney(money.items);
  const failed = money.state === "failed";
  if (!failed && total === 0) return null;
  const price = (cents: number) => formatPrice(cents, currency);
  const choices: [Canceller, string, string][] = [
    [
      "pro",
      "C’est moi",
      failed
        ? "Tout ce qui a été payé en ligne est rendu."
        : `${price(total)} sont rendus.${
            arrhes
              ? ` Ce sont des arrhes : la loi demande le double, donc ${price(arrhes)} de plus, à régler toi-même.`
              : ""
          }`,
    ],
    [
      "client",
      clientName,
      failed
        ? "Ta règle décide de ce que tu gardes."
        : shared(ifCustomer, total, price),
    ],
  ];
  return (
    <>
      {failed ? <Unread onRetry={money.read} /> : null}
      <fieldset
        className="flex flex-col gap-2"
        aria-describedby={missing ? "who-cancels-missing" : undefined}
      >
        <legend className="mb-2 text-[15px] font-medium text-ink">
          Qui annule ?
        </legend>
        {choices.map(([who, title, text], index) => (
          <label
            key={who}
            className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line px-4 py-3.5 transition-colors has-checked:border-ink has-checked:bg-paper-raised has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
          >
            <input
              ref={index === 0 ? firstRef : undefined}
              type="radio"
              name="who-cancels"
              checked={value === who}
              onChange={() => onChange(who)}
              className="mt-0.5 size-5 shrink-0 cursor-pointer accent-[var(--ink)] outline-none"
            />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-[16px] font-semibold wrap-anywhere text-ink">
                {title}
              </span>
              <span className="text-[14px] leading-snug text-ink-soft">
                {text}
              </span>
            </span>
          </label>
        ))}
        {missing ? (
          <p
            id="who-cancels-missing"
            role="alert"
            className="text-[14px] font-medium text-danger-strong"
          >
            Dis d’abord qui annule.
          </p>
        ) : null}
      </fieldset>
    </>
  );
}

/** What an absence does to it: a day is left to take a mistake back. */
export function IfAbsent({
  money,
  currency,
}: {
  money: VisitMoney;
  currency: string;
}) {
  if (money.state === "reading") return <Reading />;
  if (money.state === "failed") return <Unread onRetry={money.read} />;
  const { total, ifAbsent } = heldMoney(money.items);
  if (total === 0) return null;
  const price = (cents: number) => formatPrice(cents, currency);
  return (
    <p className="text-[15px] leading-snug text-ink">
      {shared(ifAbsent, total, price)}
      {ifAbsent ? (
        <span className="mt-1 block text-[14px] text-ink-soft">
          L’argent part dans 24 h. En cas d’erreur, remets le rendez-vous en
          confirmé avant.
        </span>
      ) : null}
    </p>
  );
}

const shared = (
  back: number,
  total: number,
  price: (cents: number) => string,
) =>
  back === 0
    ? `Tu gardes les ${price(total)} payés en ligne.`
    : back === total
      ? `${price(total)} sont rendus.`
      : `${price(back)} sont rendus, tu gardes ${price(total - back)}.`;

function Reading() {
  return (
    <p role="status" className="text-[14.5px] text-ink-soft">
      Un instant, on regarde ce qui a été payé en ligne…
    </p>
  );
}

function Unread({ onRetry }: { onRetry: () => void }) {
  return (
    <Notice
      tone="warning"
      title="Impossible de voir ce qui a été payé en ligne"
      action={<TextAction onClick={onRetry}>Réessayer</TextAction>}
    >
      Si un paiement a été fait, il suivra ta règle.
    </Notice>
  );
}
