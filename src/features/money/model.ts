import { z } from "zod";

import { formatPrice } from "@/features/agenda/client/money";

// Her money as public.money_book answers it, and what she sends back. Amounts
// are in minor units; the server computes every total.

const day = z.iso.date();
const cents = z.int();

export const receivedMethods = [
  "cash",
  "card",
  "transfer",
  "cheque",
  "other",
] as const;
const settledMethods = ["offered", "gift_card"] as const;
const incomes = ["service", "product", "tip", "other"] as const;

const dueVisitSchema = z.object({
  appointmentId: z.uuid(),
  client: z.string().nullable(),
  service: z.string().nullable(),
  startsAt: z.string(),
  total: cents,
  deposit: cents,
  due: cents,
  /** False: over, but she has not said how it went. */
  done: z.boolean(),
});
const moneyLineSchema = z.object({
  id: z.uuid(),
  source: z.enum(["manual", "online", "spent"]),
  kind: z.enum(["received", "returned", "settled", "spent"]),
  amount: cents,
  method: z.string().optional(),
  label: z.string().nullish(),
  day,
  /** False: a test payment, shown but never counted. */
  live: z.boolean().optional(),
  corrected: z.boolean().optional(),
  client: z.string().nullish(),
  service: z.string().nullish(),
  monthly: z.boolean().optional(),
  endsOn: day.nullish(),
});
export const moneyBookSchema = z.object({
  today: day,
  month: day,
  opened: day,
  currency: z.string(),
  todayReceived: cents,
  received: cents,
  spent: cents,
  dueCount: z.int(),
  dueTotal: cents,
  due: z.array(dueVisitSchema),
  /** Cards kept whose no-show fee she can ask, or has asked. */
  fees: z.array(
    z.object({
      appointmentId: z.uuid(),
      client: z.string().nullable(),
      service: z.string(),
      startsAt: z.string(),
      amount: cents,
      absent: z.boolean(),
      state: z.enum(["ask", "asked", "review"]),
    }),
  ),
  lines: z.array(moneyLineSchema),
  months: z.array(z.object({ month: day, received: cents, spent: cents })),
});
export type MoneyBook = z.infer<typeof moneyBookSchema>;
export type DueVisit = MoneyBook["due"][number];
export type FeeVisit = MoneyBook["fees"][number];
export type MoneyLine = MoneyBook["lines"][number];

const amount = z.int().min(1).max(99_999_999);
const received = {
  requestId: z.uuid(),
  kind: z.literal("received"),
  amount,
  method: z.enum(receivedMethods),
};
export const readMoneySchema = z.strictObject({ month: day.optional() });
export const receiveMoneySchema = z.union([
  // The day it came in; the visit's own when absent.
  z.strictObject({
    ...received,
    visitId: z.uuid(),
    due: amount,
    day: day.optional(),
  }),
  z.strictObject({
    requestId: z.uuid(),
    kind: z.literal("settled"),
    amount,
    method: z.enum(settledMethods),
    visitId: z.uuid(),
    due: amount,
  }),
  z.strictObject({ ...received, label: z.enum(incomes), day }),
]);
export type ReceiveMoney = z.infer<typeof receiveMoneySchema>;
export const correctMoneySchema = z.strictObject({ id: z.uuid() });
export const chargeFeeSchema = z.strictObject({ visitId: z.uuid() });
export const spendMoneySchema = z.strictObject({
  requestId: z.uuid(),
  label: z.string().trim().min(1).max(80),
  amount,
  day,
  monthly: z.boolean(),
});
export const endExpenseSchema = z.strictObject({
  id: z.uuid(),
  remove: z.boolean(),
});

export const methodLabels: Record<string, string> = {
  cash: "Espèces",
  card: "Carte",
  transfer: "Virement",
  cheque: "Chèque",
  other: "Autre moyen",
  offered: "Offert",
  gift_card: "Carte cadeau",
  online: "En ligne",
};
export const incomeLabels: Record<(typeof incomes)[number], string> = {
  service: "Prestation",
  product: "Vente",
  tip: "Pourboire",
  other: "Autre",
};
const onlineLabels: Record<string, string> = {
  acompte: "Acompte",
  arrhes: "Arrhes",
  fee: "Frais d’absence",
  total: "Paiement complet",
  balance: "Reste réglé",
};

/** "40 €", "40,50 €": no cents when there are none. */
export const euros = (value: number, currency = "EUR") =>
  formatPrice(value, currency).replace(/,00(?=\D*$)/, "");

/** What a line of her history is about. */
export function lineTitle(line: MoneyLine) {
  if (line.source === "spent") return line.label ?? "Dépense";
  const who = [line.client, line.service].filter(Boolean).join(" · ");
  return (
    who || incomeLabels[line.label as keyof typeof incomeLabels] || "Paiement"
  );
}

/** A refund goes back on the card, unless the owner handed it over. */
export const givenBy = (method?: string | null) =>
  method === "cash"
    ? "en espèces"
    : method === "transfer"
      ? "par virement"
      : "en ligne";

export function lineDetail(line: MoneyLine) {
  if (line.source === "spent")
    return line.monthly
      ? line.endsOn
        ? "Tous les mois, arrêtée"
        : "Tous les mois"
      : "Dépense";
  const how = methodLabels[line.method ?? ""] ?? "Paiement";
  return line.source !== "online"
    ? how
    : line.kind === "returned"
      ? `Remboursement · ${givenBy(line.method)}`
      : `${onlineLabels[line.label ?? ""] ?? "Paiement"} · en ligne`;
}

/** Whether a line weighs on the month's total. */
export const counts = (line: MoneyLine) =>
  line.live !== false && !line.corrected && line.kind !== "settled";

/** The lines by day, as they come: latest day first. */
export function byDay(lines: MoneyLine[]) {
  const days: { day: string; lines: MoneyLine[] }[] = [];
  for (const line of lines) {
    const last = days.at(-1);
    if (last?.day === line.day) last.lines.push(line);
    else days.push({ day: line.day, lines: [line] });
  }
  return days;
}
