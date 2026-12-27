import type { OnlineMoney } from "@/features/client-payments/contracts";
import type { MoneyBook, MoneyLine } from "@/features/money/model";
import type { MoneyActions } from "@/features/money/money-actions";

import { SAMPLE_TODAY, sampleWeek } from "./sample-week";

// An invented book kept in memory: the preview confirms, corrects and spends
// for real, and forgets everything on reload.

const id = (index: number) =>
  `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
const line = (
  index: number,
  day: string,
  amount: number,
  method: string,
  client: string | null,
  service: string | null,
  extra: Partial<MoneyLine> = {},
): MoneyLine => ({
  id: id(index),
  source: "manual",
  kind: "received",
  amount,
  method,
  label: null,
  day,
  live: true,
  corrected: false,
  client,
  service,
  ...extra,
});
const spent = (
  index: number,
  day: string,
  amount: number,
  label: string,
  monthly = false,
): MoneyLine => ({
  id: id(index),
  source: "spent",
  kind: "spent",
  amount,
  label,
  day,
  monthly,
  endsOn: null,
});
const start: MoneyLine[] = [
  line(
    1,
    "2026-10-27",
    2500,
    "online",
    "Yasmine Laurent",
    "Pose volume russe",
    {
      source: "online",
      label: "acompte",
    },
  ),
  line(2, "2026-10-26", 9000, "card", "Amel Kaci", "Pose volume"),
  line(3, "2026-10-26", 6000, "cash", "Lucie Perrin", "Rehaussement de cils"),
  line(4, "2026-10-26", 6000, "card", "Lucie Perrin", "Rehaussement de cils", {
    corrected: true,
  }),
  line(12, "2026-10-26", 1400, "online", "Karim Vidal", "Pose volume", {
    source: "online",
    kind: "returned",
    label: "acompte",
  }),
  spent(5, "2026-10-24", 4680, "Produits"),
  line(6, "2026-10-24", 1800, "cash", null, null, { label: "product" }),
  line(7, "2026-10-23", 8500, "card", "Nora Benali", "Pose mixte"),
  line(8, "2026-10-22", 5000, "offered", "Sofia Dias", "Remplissage", {
    kind: "settled",
  }),
  line(9, "2026-10-20", 64000, "transfer", "Clara Moreau", "Forfait mariée"),
  spent(10, "2026-10-05", 38000, "Loyer", true),
  spent(11, "2026-10-03", 2900, "Assurance", true),
];
const past = [
  ["2026-05-01", 92000, 41000],
  ["2026-06-01", 124500, 46200],
  ["2026-07-01", 158000, 52000],
  ["2026-08-01", 61000, 40900],
  ["2026-09-01", 171500, 58300],
] as const;

/**
 * One goes back by itself, one is stuck, one waits for the balance, and one
 * was paid while its slot was going to someone else.
 */
export const sampleRefunds: OnlineMoney[] = [
  {
    id: id(80),
    appointmentId: id(80),
    label: "acompte",
    amount: 2850,
    live: true,
    state: "refunding",
    refundCents: 1425,
    waiting: false,
    refundIfCustomerCancels: null,
    refundIfAbsent: null,
    feeIfCustomerCancels: null,
    feeIfAbsent: null,
    service: "Pose volume russe",
    client: "Hugo Lambert",
    contact: null,
    startsAt: "2026-10-29T09:00:00.000Z",
  },
  {
    id: id(81),
    appointmentId: id(81),
    label: "total",
    amount: 6500,
    live: true,
    state: "review",
    refundCents: 6500,
    waiting: false,
    refundIfCustomerCancels: null,
    refundIfAbsent: null,
    feeIfCustomerCancels: null,
    feeIfAbsent: null,
    service: "Rehaussement & teinture",
    client: "Inès Faure",
    contact: null,
    startsAt: "2026-10-22T14:00:00.000Z",
  },
  {
    id: id(82),
    appointmentId: id(82),
    label: "arrhes",
    amount: 4000,
    live: true,
    state: "refunding",
    refundCents: 4000,
    waiting: true,
    refundIfCustomerCancels: null,
    refundIfAbsent: null,
    feeIfCustomerCancels: null,
    feeIfAbsent: null,
    service: "Pose mixte",
    client: "Samir Colin",
    contact: null,
    startsAt: "2026-10-28T13:00:00.000Z",
  },
  {
    id: id(83),
    appointmentId: null,
    label: "acompte",
    amount: 2000,
    live: true,
    state: "refunding",
    refundCents: 2000,
    waiting: false,
    refundIfCustomerCancels: null,
    refundIfAbsent: null,
    feeIfCustomerCancels: null,
    feeIfAbsent: null,
    service: "Pose mixte",
    client: "Awa Diallo",
    contact: "awa@example.com",
    startsAt: "2026-10-30T10:00:00.000Z",
  },
];

export function sampleMoney() {
  let lines = start;
  let refunds = sampleRefunds;
  let due = sampleWeek.appointments
    .filter(
      (visit) =>
        visit.localEndsAt <= `${SAMPLE_TODAY}T14:05` &&
        (visit.status === "completed" || visit.status === "confirmed") &&
        !["Amel Kaci", "Lucie Perrin"].includes(visit.client.displayName),
    )
    .sort((a, b) => b.localStartsAt.localeCompare(a.localStartsAt))
    .map((visit) => ({
      appointmentId: visit.id,
      client: visit.client.displayName,
      service: visit.service.name,
      startsAt: visit.localStartsAt.slice(0, 16),
      total: visit.priceCents,
      deposit: 0,
      due: visit.priceCents,
      done: visit.status === "completed",
    }));
  let fees: MoneyBook["fees"] = [
    {
      appointmentId: id(90),
      client: "Manon Girard",
      service: "Remplissage",
      startsAt: "2026-10-24T10:30",
      amount: 2000,
      absent: true,
      state: "ask",
    },
    {
      appointmentId: id(91),
      client: "Paul Carlier",
      service: "Pose mixte",
      startsAt: "2026-10-26T18:00",
      amount: 2500,
      absent: false,
      state: "ask",
    },
  ];
  const closed = new Map<string, (typeof due)[number]>();

  function book(month = `${SAMPLE_TODAY.slice(0, 7)}-01`): MoneyBook {
    const counted = lines.filter(
      (item) => !item.corrected && item.kind !== "settled",
    );
    const total = (items: MoneyLine[], kind: MoneyLine["kind"]) =>
      items
        .filter((item) => item.kind === kind)
        .reduce((sum, item) => sum + item.amount, 0);
    const months = [
      ...past.map(([at, received, out]) => ({
        month: at as string,
        received: received as number,
        spent: out as number,
      })),
      {
        month: "2026-10-01",
        received: total(counted, "received") - total(counted, "returned"),
        spent: total(counted, "spent"),
      },
    ];
    const shown = months.find((item) => item.month === month) ?? months.at(-1)!;
    return {
      today: SAMPLE_TODAY,
      month: shown.month,
      opened: "2026-10-01",
      currency: "EUR",
      todayReceived: total(
        counted.filter((item) => item.day === SAMPLE_TODAY),
        "received",
      ),
      received: shown.received,
      spent: shown.spent,
      dueCount: due.length,
      dueTotal: due.reduce((sum, item) => sum + item.due, 0),
      due,
      fees,
      lines: shown.month === "2026-10-01" ? lines : [],
      months,
    };
  }
  const ok = <T>(data: T) =>
    new Promise<{ ok: true; data: T }>((done) =>
      setTimeout(() => done({ ok: true, data }), 160),
    );
  const add = (item: MoneyLine) => {
    lines = [...lines, item].sort((a, b) => b.day.localeCompare(a.day));
    return item.id;
  };

  const actions: MoneyActions = {
    getOnlineMoneyAction: () => ok(refunds),
    retryRefundAction: (input) => {
      const { id } = input as { id: string };
      refunds = refunds.map((item) =>
        item.id === id ? { ...item, state: "refunding" } : item,
      );
      return ok(true);
    },
    markRefundGivenAction: (input) => {
      const data = input as { id: string; method: string };
      const item = refunds.find((refund) => refund.id === data.id)!;
      refunds = refunds.filter((refund) => refund !== item);
      add({
        id: item.id,
        source: "online",
        kind: "returned",
        amount: item.refundCents ?? item.amount,
        method: data.method,
        label: item.label,
        day: SAMPLE_TODAY,
        live: true,
        corrected: false,
        client: item.client,
        service: item.service,
      });
      return ok(true);
    },
    getMoneyBookAction: (input) =>
      ok(book((input as { month?: string }).month)),
    receiveMoneyAction: (input) => {
      const data = input as {
        requestId: string;
        kind: "received" | "settled";
        amount: number;
        method: string;
        visitId?: string;
        label?: string;
        day?: string;
      };
      const visit = due.find((item) => item.appointmentId === data.visitId);
      if (visit) {
        closed.set(data.requestId, visit);
        due = due
          .map((item) =>
            item === visit ? { ...item, due: item.due - data.amount } : item,
          )
          .filter((item) => item.due > 0);
      }
      return ok(
        add({
          id: data.requestId,
          source: "manual",
          kind: data.kind,
          amount: data.amount,
          method: data.method,
          label: data.label ?? null,
          day: data.day ?? visit!.startsAt.slice(0, 10),
          live: true,
          corrected: false,
          client: visit?.client ?? null,
          service: visit?.service ?? null,
        }),
      );
    },
    correctMoneyAction: (input) => {
      const target = (input as { id: string }).id;
      lines = lines.map((item) =>
        item.id === target ? { ...item, corrected: true } : item,
      );
      const visit = closed.get(target);
      if (visit)
        due = [
          visit,
          ...due.filter((item) => item.appointmentId !== visit.appointmentId),
        ];
      return ok(true);
    },
    chargeFeeAction: (input) => {
      const { visitId } = input as { visitId: string };
      fees = fees.map((item) =>
        item.appointmentId === visitId ? { ...item, state: "asked" } : item,
      );
      return ok(true);
    },
    spendMoneyAction: (input) => {
      const data = input as {
        requestId: string;
        label: string;
        amount: number;
        day: string;
        monthly: boolean;
      };
      return ok(
        add({
          id: data.requestId,
          source: "spent",
          kind: "spent",
          amount: data.amount,
          label: data.label,
          day: data.day,
          monthly: data.monthly,
          endsOn: null,
        }),
      );
    },
    endExpenseAction: (input) => {
      const data = input as { id: string; remove: boolean };
      lines = data.remove
        ? lines.filter((item) => item.id !== data.id)
        : lines.map((item) =>
            item.id === data.id ? { ...item, endsOn: SAMPLE_TODAY } : item,
          );
      return ok(true);
    },
  };
  return { actions, book };
}
