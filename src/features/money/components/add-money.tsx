"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { TextField } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { describeError } from "@/features/auth/client/error-copy";
import { parsePriceCents } from "@/features/services/client/service-form";

import {
  incomeLabels,
  methodLabels,
  receivedMethods,
  type ReceiveMoney,
} from "../model";
import { useMoneyActions } from "../money-actions";

// What no appointment knows about: a sale at the counter, a tip, and every
// expense. Expenses can repeat each month (rent, insurance).

const expenses = [
  "Produits",
  "Loyer",
  "Matériel",
  "Transport",
  "Assurance",
  "Téléphone",
];
type Income = keyof typeof incomeLabels;

export function AddMoney({
  open,
  today,
  onClose,
  onAdded,
}: {
  open: boolean;
  today: string;
  onClose: () => void;
  onAdded: (text: string) => void;
}) {
  const actions = useMoneyActions();
  const [side, setSide] = useState<"in" | "out">("out");
  const [amount, setAmount] = useState("");
  const [income, setIncome] = useState<Income>("product");
  const [method, setMethod] =
    useState<(typeof receivedMethods)[number]>("cash");
  const [expense, setExpense] = useState("");
  const [monthly, setMonthly] = useState(false);
  const [day, setDay] = useState(today);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<UiError | null>(null);
  // One request per command: a retry after a lost answer adds nothing twice.
  const request = useRef<{ key: string; id: string } | null>(null);
  const first = useRef<HTMLInputElement>(null);

  const cents = parsePriceCents(amount);
  const errors = {
    amount:
      cents === null || cents < 1
        ? "Écris un montant, par exemple 25."
        : undefined,
    expense:
      side === "out" && !expense.trim()
        ? "Dis à quoi elle a servi."
        : undefined,
    day:
      !day || day > today
        ? "Choisis un jour déjà passé, ou aujourd’hui."
        : undefined,
  };

  async function save() {
    setTried(true);
    if (busy || errors.amount || errors.expense || errors.day || !cents) return;
    const key = [side, cents, income, method, expense, monthly, day].join("|");
    if (request.current?.key !== key)
      request.current = { key, id: crypto.randomUUID() };
    const requestId = request.current.id;
    setBusy(true);
    setError(null);
    const result = await callAction(() =>
      side === "in"
        ? actions.receiveMoneyAction({
            requestId,
            kind: "received",
            amount: cents,
            method,
            label: income,
            day,
          } satisfies ReceiveMoney)
        : actions.spendMoneyAction({
            requestId,
            label: expense,
            amount: cents,
            day,
            monthly,
          }),
    );
    setBusy(false);
    if (result.ok)
      onAdded(side === "in" ? "Ajouté à ce que tu as reçu." : "Dépense notée.");
    else setError(result.error);
  }

  const copy = error ? describeError(error) : null;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Ajouter"
      initialFocus={first}
      footer={
        <Button
          fullWidth
          state={busy ? "loading" : "idle"}
          loadingLabel="J’enregistre"
          onClick={() => void save()}
        >
          {side === "in" ? "Noter ce que j’ai reçu" : "Noter la dépense"}
        </Button>
      }
    >
      <div className="flex flex-col gap-6">
        <ChoiceChips
          legend="Qu’est-ce que tu notes ?"
          name="money-side"
          value={side}
          options={[
            { value: "out", label: "Une dépense" },
            { value: "in", label: "De l’argent reçu" },
          ]}
          onChange={setSide}
        />
        <TextField
          ref={first}
          label="Montant"
          inputMode="decimal"
          autoComplete="off"
          placeholder="25"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          error={tried ? errors.amount : undefined}
          trailing={<span className="pr-3 text-ink-muted">€</span>}
        />
        {side === "out" ? (
          <>
            <div className="flex flex-col gap-3">
              <TextField
                label="Pour quoi ?"
                value={expense}
                maxLength={80}
                onChange={(event) => setExpense(event.target.value)}
                hint="N’écris pas de nom de personne ici."
                error={tried ? errors.expense : undefined}
              />
              <div className="flex flex-wrap gap-2">
                {expenses.map((label) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={expense === label}
                    onClick={() => setExpense(label)}
                    className="h-11 cursor-pointer rounded-full border border-line bg-paper-raised px-4 text-[14.5px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink aria-pressed:border-ink aria-pressed:text-ink"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 text-[15px] text-ink">
              <span>
                Tous les mois
                <span className="block text-[13.5px] text-ink-muted">
                  Comptée chaque mois, jusqu’à ce que tu l’arrêtes.
                </span>
              </span>
              <Switch
                checked={monthly}
                onChange={(event) => setMonthly(event.target.checked)}
              />
            </label>
          </>
        ) : (
          <>
            <ChoiceChips
              legend="C’était pour"
              name="money-income"
              value={income}
              options={(Object.keys(incomeLabels) as Income[]).map((value) => ({
                value,
                label: incomeLabels[value],
              }))}
              onChange={setIncome}
            />
            <ChoiceChips
              legend="Payé par"
              name="money-method"
              value={method}
              options={receivedMethods.map((value) => ({
                value,
                label: methodLabels[value]!,
              }))}
              onChange={setMethod}
            />
          </>
        )}
        <TextField
          label={monthly && side === "out" ? "Depuis le" : "Le"}
          type="date"
          max={today}
          value={day}
          onChange={(event) => setDay(event.target.value)}
          error={tried ? errors.day : undefined}
        />
        {copy ? (
          <Notice
            tone={error?.code === "network" ? "offline" : "error"}
            title={copy.title}
          >
            {copy.message}
          </Notice>
        ) : null}
      </div>
    </Sheet>
  );
}
