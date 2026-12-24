import { expect, it } from "vitest";

import { byDay, counts, receiveMoneySchema, type MoneyLine } from "./model";

const line = (extra: Partial<MoneyLine>): MoneyLine =>
  ({
    id: "a",
    source: "manual",
    kind: "received",
    amount: 100,
    method: "cash",
    label: null,
    day: "2026-12-23",
    live: true,
    corrected: false,
    client: null,
    service: null,
    ...extra,
  }) as MoneyLine;

it("counts only money that really came in", () => {
  expect(counts(line({}))).toBe(true);
  expect(counts(line({ corrected: true }))).toBe(false);
  expect(counts(line({ live: false }))).toBe(false);
  expect(counts(line({ kind: "settled", method: "offered" }))).toBe(false);
});

it("groups the lines by day, in the order received", () => {
  const days = byDay([
    line({ id: "a" }),
    line({ id: "b" }),
    line({ id: "c", day: "2026-12-22" }),
  ]);
  expect(days.map(({ day, lines }) => [day, lines.length])).toEqual([
    ["2026-12-23", 2],
    ["2026-12-22", 1],
  ]);
});

it("never takes free text, which could name someone, on money received", () => {
  const input = {
    requestId: "90febd5e-2b46-4413-b92b-b44ec5fb2802",
    kind: "received",
    amount: 100,
    method: "cash",
    day: "2026-12-23",
  };
  expect(
    receiveMoneySchema.safeParse({ ...input, label: "product" }).success,
  ).toBe(true);
  expect(
    receiveMoneySchema.safeParse({ ...input, label: "Inès, reste dû" }).success,
  ).toBe(false);
});

it("takes the day a visit was paid, but not on what is never counted", () => {
  const visit = {
    requestId: "90febd5e-2b46-4413-b92b-b44ec5fb2802",
    amount: 100,
    visitId: "90febd5e-2b46-4413-b92b-b44ec5fb2803",
    due: 100,
  };
  const paid = { ...visit, kind: "received", method: "cash" };
  expect(receiveMoneySchema.safeParse(paid).success).toBe(true);
  expect(
    receiveMoneySchema.safeParse({ ...paid, day: "2026-12-15" }).success,
  ).toBe(true);
  expect(
    receiveMoneySchema.safeParse({
      ...visit,
      kind: "settled",
      method: "offered",
      day: "2026-12-15",
    }).success,
  ).toBe(false);
});
