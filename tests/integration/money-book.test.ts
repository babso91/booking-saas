import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";

import {
  createBusiness,
  createClientRecord,
  createProfessional,
  createService,
  db,
  insertAppointment,
} from "./support/fixtures";

const DAY = 86_400_000;

async function prepare() {
  const { client, userId } = await createProfessional("money");
  const { id } = await createBusiness(userId, { timezone: "Europe/Paris" });
  const serviceId = await createService(id, {
    name: "Coupe",
    priceCents: 4000,
  });
  const clientId = await createClientRecord(
    id,
    `${randomUUID()}@test.local`,
    "Lou",
  );
  const book = async (month?: string) =>
    (
      await client
        .rpc("money_book", { p_business_id: id, p_month: month })
        .throwOnError()
    ).data as Record<string, never> & {
      today: string;
      todayReceived: number;
      received: number;
      spent: number;
      dueCount: number;
      dueTotal: number;
      due: { appointmentId: string; due: number; deposit: number }[];
      lines: {
        id: string;
        kind: string;
        source: string;
        live: boolean;
        corrected: boolean;
        day: string;
      }[];
      months: { month: string; received: number; spent: number }[];
    };
  // Opened three days ago: the visits below are hers to confirm.
  await book();
  await db.query(
    "update private.money_books set opened_at=now()-interval '3 days' where business_id=$1",
    [id],
  );
  let hour = 0;
  const visit = async (status = "completed") => {
    // Long over, one after the other, never two at once.
    const start = Date.now() - DAY - (hour += 2) * 3_600_000;
    const appointment = await insertAppointment({
      businessId: id,
      serviceId,
      clientId,
      startsAt: new Date(start).toISOString(),
      endsAt: new Date(start + 3_600_000).toISOString(),
    });
    if (status !== "confirmed")
      await db.query("update public.appointments set status=$2 where id=$1", [
        appointment,
        status,
      ]);
    return appointment;
  };
  const receive = (
    input: Partial<{
      request: string;
      kind: string;
      amount: number;
      method: string;
      visit: string;
      due: number;
      label: string;
      day: string;
    }>,
  ) =>
    client.rpc("money_receive", {
      p_business_id: id,
      p_request_id: input.request ?? randomUUID(),
      p_kind: input.kind ?? "received",
      p_amount: input.amount ?? 4000,
      p_method: input.method ?? "cash",
      p_appointment_id: input.visit,
      p_due: input.due,
      p_label: input.label,
      p_day: input.day,
    });
  return { client, id, userId, serviceId, clientId, book, visit, receive };
}

it("asks about a finished visit, counts it once confirmed, and closes it", async () => {
  const x = await prepare();
  const done = await x.visit();
  const open = await x.visit("confirmed");
  await x.visit("no_show");
  await x.visit("cancelled");
  let book = await x.book();
  expect(book.due.map((v) => v.appointmentId).sort()).toEqual(
    [done, open].sort(),
  );
  expect(book).toMatchObject({ dueCount: 2, dueTotal: 8000 });
  expect(book.months.at(-1)!.received).toBe(0);

  const request = randomUUID();
  const first = await x
    .receive({ request, visit: open, due: 4000 })
    .throwOnError();
  // The same tap sent again is the same line; a second phone is refused.
  expect(
    (await x.receive({ request, visit: open, due: 4000 }).throwOnError()).data,
  ).toBe(first.data);
  expect(
    (await x.receive({ visit: open, due: 4000 })).error?.message,
  ).toContain("stale_payment");
  const status = await db.query(
    "select status from public.appointments where id=$1",
    [open],
  );
  expect(status.rows[0].status).toBe("completed");

  // Two phones at the same moment: one line only.
  const both = await Promise.all([
    x.receive({ visit: done, due: 4000 }),
    x.receive({ visit: done, due: 4000 }),
  ]);
  expect(both.filter((answer) => !answer.error)).toHaveLength(1);
  book = await x.book();
  expect(book.dueCount).toBe(0);
  expect(book.months.reduce((total, month) => total + month.received, 0)).toBe(
    8000,
  );
});

it("keeps a partial payment due, an offered rest uncounted, and a tip counted", async () => {
  const x = await prepare();
  const part = await x.visit();
  await x.receive({ visit: part, due: 4000, amount: 1500 }).throwOnError();
  expect((await x.book()).due).toMatchObject([
    { appointmentId: part, due: 2500 },
  ]);
  expect(
    (
      await x.receive({
        visit: part,
        due: 2500,
        amount: 2600,
        kind: "settled",
        method: "offered",
      })
    ).error,
  ).not.toBeNull();
  await x
    .receive({
      visit: part,
      due: 2500,
      amount: 2500,
      kind: "settled",
      method: "offered",
    })
    .throwOnError();
  const tip = await x.visit();
  await x
    .receive({ visit: tip, due: 4000, amount: 4500, method: "card" })
    .throwOnError();
  const book = await x.book();
  expect(book.dueCount).toBe(0);
  expect(book.months.reduce((sum, month) => sum + month.received, 0)).toBe(
    6000,
  );
});

it("takes a real deposit off what is due, and never counts a test one", async () => {
  const x = await prepare();
  const paid = await x.visit();
  const tested = await x.visit();
  const deposit = (appointment: string, live: boolean) =>
    db.query(
      `insert into private.client_checkouts(business_id,service_id,request_id,fingerprint,network_key,
        account_id,rule,total,amount,occupied,expires_at,state,appointment_id,paid_at,livemode)
       values($1,$2,gen_random_uuid(),'f','n','acct_test','{"mode":"deposit","label":"acompte"}',4000,1000,
        tstzrange(now(),now()+interval '1 hour'),now(),'confirmed',$3,now(),$4)`,
      [x.id, x.serviceId, appointment, live],
    );
  await deposit(paid, true);
  await deposit(tested, false);
  const book = await x.book();
  expect(book.todayReceived).toBe(1000);
  expect(
    Object.fromEntries(book.due.map((v) => [v.appointmentId, v.due])),
  ).toEqual({ [paid]: 3000, [tested]: 4000 });
  expect(
    book.lines.filter((line) => line.source === "online").map((l) => l.live),
  ).toEqual(expect.arrayContaining([true, false]));
});

it("never takes a deposit for a visit that happened", async () => {
  const x = await prepare();
  const open = await x.visit("confirmed");
  const absent = await x.visit("confirmed");
  for (const [appointment, mode] of [
    [open, "deposit"],
    [absent, "deposit"],
  ])
    await db.query(
      `insert into private.client_checkouts(business_id,service_id,request_id,fingerprint,network_key,
        account_id,rule,total,amount,occupied,expires_at,state,appointment_id,paid_at,livemode)
       values($1,$2,gen_random_uuid(),'f','n','acct_test',jsonb_build_object('mode',$4::text,'label','acompte'),4000,1000,
        tstzrange(now(),now()+interval '1 hour'),now(),'confirmed',$3,now(),true)`,
      [x.id, x.serviceId, appointment, mode],
    );
  // Read as often as she likes: only her own gesture closes a visit.
  await x.book();
  await x.book();
  const status = async (id: string) =>
    (await db.query("select status from public.appointments where id=$1", [id]))
      .rows[0].status;
  expect([await status(open), await status(absent)]).toEqual([
    "confirmed",
    "confirmed",
  ]);
  await db.query(
    "update public.appointments set status='no_show' where id=$1",
    [absent],
  );
  const book = await x.book();
  expect(book.due.map((visit) => visit.appointmentId)).toEqual([open]);
  // Kept: the deposit was received. Nothing more is asked of her absence.
  expect(book.todayReceived).toBe(2000);
  expect((await x.receive({ visit: absent, due: 3000 })).error).not.toBeNull();
  expect(await status(absent)).toBe("no_show");
});

it("keeps its chain whole when a customer is erased, and holds no name", async () => {
  const x = await prepare();
  const visit = await x.visit();
  await x.receive({ visit, due: 4000 }).throwOnError();
  await x.receive({ label: "product", amount: 1200 }).throwOnError();
  expect((await x.receive({ label: "Vernis de Lou" })).error).not.toBeNull();
  const { rows } = await db.query(
    "select version from public.clients where id=$1",
    [x.clientId],
  );
  await x.client
    .rpc("privacy_erase_client", {
      p_business_id: x.id,
      p_client_id: x.clientId,
      p_expected_version: rows[0].version,
    })
    .throwOnError();
  const chain = await db.query(
    `select r.chain = private.money_chain(r, lag(r.chain) over (order by r.number)) as whole,
       row_to_json(r)::text as line
     from private.money_received r where r.business_id=$1`,
    [x.id],
  );
  expect(chain.rows.map((row) => row.whole)).toEqual([true, true]);
  const book = await x.book();
  expect(JSON.stringify([chain.rows, book.lines])).not.toContain("Lou");
  expect(book.months.reduce((sum, month) => sum + month.received, 0)).toBe(
    5200,
  );
});

it("corrects by adding, never by erasing", async () => {
  const x = await prepare();
  const visit = await x.visit();
  const { data: id } = await x.receive({ visit, due: 4000 }).throwOnError();
  for (let tries = 0; tries < 2; tries++)
    await x.client
      .rpc("money_correct", { p_business_id: x.id, p_id: id! })
      .throwOnError();
  const book = await x.book();
  expect(book.dueTotal).toBe(4000);
  expect(book.months.reduce((sum, month) => sum + month.received, 0)).toBe(0);
  const rows = await db.query(
    "select corrects from private.money_received where business_id=$1",
    [x.id],
  );
  expect(rows.rowCount).toBe(2);
  // Numbered, and each line sealed with the one before.
  const chain = await db.query(
    `select r.number, r.chain = private.money_chain(r,
       lag(r.chain) over (order by r.number)) as whole
     from private.money_received r where r.business_id=$1 order by r.number`,
    [x.id],
  );
  expect(chain.rows).toEqual([
    { number: 1, whole: true },
    { number: 2, whole: true },
  ]);
  for (const sql of [
    "update private.money_received set amount=1 where business_id=$1",
    "delete from private.money_received where business_id=$1",
  ])
    await expect(db.query(sql, [x.id])).rejects.toThrow("append_only");
  // It can be confirmed again, and closing the business takes everything.
  await x.receive({ visit, due: 4000 }).throwOnError();
  await db.query("delete from public.businesses where id=$1", [x.id]);
});

it("numbers payments sent at the same moment, without a gap or a double", async () => {
  const x = await prepare();
  const request = randomUUID();
  const twice = { request, label: "product", amount: 700 };
  const answers = await Promise.all([
    ...Array.from({ length: 6 }, (_, i) =>
      x.receive({ label: "product", amount: 100 + i }),
    ),
    x.receive(twice),
    x.receive(twice),
  ]);
  expect(answers.map((answer) => answer.error)).toEqual(Array(8).fill(null));
  expect(answers[6]!.data).toBe(answers[7]!.data);
  const { rows } = await db.query(
    `select r.number, r.chain = private.money_chain(r,
       lag(r.chain) over (order by r.number)) as whole
     from private.money_received r where r.business_id=$1 order by r.number`,
    [x.id],
  );
  expect(rows).toEqual(
    Array.from({ length: 7 }, (_, i) => ({ number: i + 1, whole: true })),
  );
  // The same request, for something else, is refused.
  expect((await x.receive({ ...twice, amount: 800 })).error?.message).toContain(
    "idempotency_conflict",
  );
});

it("never asks to be paid again for a visit taken from a package", async () => {
  const x = await prepare();
  const visit = await x.visit();
  const { rows } = await db.query(
    `insert into private.session_packages(business_id,client_id,service_id,issue_request,title,sessions,remaining)
     values ($1,$2,$3,$4,'Cinq séances',5,4) returning id`,
    [x.id, x.clientId, x.serviceId, randomUUID()],
  );
  await db.query(
    `insert into private.session_debits(business_id,package_id,appointment_id,request_id,starts_at)
     select business_id,$2,id,$3,starts_at from public.appointments where id=$1`,
    [visit, rows[0].id, randomUUID()],
  );
  expect((await x.book()).dueCount).toBe(0);
  expect((await x.receive({ visit, due: 4000 })).error?.message).toContain(
    "stale_payment",
  );
  // The session given back: the visit is hers to settle again.
  await db.query(
    "update private.session_debits set credited_at=now() where appointment_id=$1",
    [visit],
  );
  expect((await x.book()).dueTotal).toBe(4000);
});

it("counts a late payment the day it came in, else the day of the visit", async () => {
  const x = await prepare();
  const { today } = await x.book();
  const late = await x.visit();
  const sent = { request: randomUUID(), visit: late, due: 4000 };
  const { data: id } = await x.receive({ ...sent, day: today }).throwOnError();
  // Sent again: the same line, unless it now says another day.
  for (const day of [today, undefined])
    expect((await x.receive({ ...sent, day }).throwOnError()).data).toBe(id);
  const other = new Date(Date.parse(today) - 5 * DAY).toISOString();
  expect(
    (await x.receive({ ...sent, day: other.slice(0, 10) })).error?.message,
  ).toContain("idempotency_conflict");
  expect((await x.book()).todayReceived).toBe(4000);
  const then = await x.visit();
  await x.receive({ visit: then, due: 4000 }).throwOnError();
  const days = await db.query(
    `select r.id = $2 as late, r.day = $3::date as today,
       r.day = (a.starts_at at time zone 'Europe/Paris')::date as visit
     from private.money_received r join public.appointments a on a.id=r.appointment_id
     where r.business_id=$1 order by r.number`,
    [x.id, id, today],
  );
  expect(days.rows).toEqual([
    { late: true, today: true, visit: false },
    { late: false, today: false, visit: true },
  ]);
  expect((await x.book()).dueCount).toBe(0);
});

it("repeats a monthly expense until it stops", async () => {
  const x = await prepare();
  const spend = (label: string, day?: string, monthly = false) =>
    x.client
      .rpc("money_spend", {
        p_business_id: x.id,
        p_request_id: randomUUID(),
        p_label: label,
        p_amount: 1000,
        p_day: day,
        p_monthly: monthly,
      })
      .throwOnError();
  const { today } = await x.book();
  await spend("Produits");
  const before = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  before.setUTCMonth(before.getUTCMonth() - 2);
  const start = before.toISOString().slice(0, 10);
  const { data: rent } = await spend("Loyer", start, true);
  let book = await x.book();
  expect(book.months.slice(-3).map((month) => month.spent)).toEqual([
    1000, 1000, 2000,
  ]);
  await x.client
    .rpc("money_spend_end", {
      p_business_id: x.id,
      p_id: rent!,
      p_remove: false,
    })
    .throwOnError();
  expect((await x.book()).months.at(-1)!.spent).toBe(2000);
  await x.client
    .rpc("money_spend_end", {
      p_business_id: x.id,
      p_id: rent!,
      p_remove: true,
    })
    .throwOnError();
  book = await x.book();
  expect(book.months.map((month) => month.spent)).toEqual([
    0, 0, 0, 0, 0, 1000,
  ]);
  await expect(
    spend("Demain", new Date(Date.parse(today) + DAY).toISOString()),
  ).rejects.toThrow();
});

it("belongs to the owner alone", async () => {
  const x = await prepare();
  const visit = await x.visit();
  const other = await createProfessional("money-other");
  const helper = await createProfessional("money-helper");
  await db.query(
    "insert into public.business_members(business_id,user_id,role) values($1,$2,'admin')",
    [x.id, helper.userId],
  );
  for (const who of [other, helper]) {
    const answers = await Promise.all([
      who.client.rpc("money_book", { p_business_id: x.id }),
      who.client.rpc("money_receive", {
        p_business_id: x.id,
        p_request_id: randomUUID(),
        p_kind: "received",
        p_amount: 4000,
        p_method: "cash",
        p_appointment_id: visit,
        p_due: 4000,
      }),
      who.client.rpc("money_spend", {
        p_business_id: x.id,
        p_request_id: randomUUID(),
        p_label: "Loyer",
        p_amount: 1,
      }),
    ]);
    expect(answers.map((answer) => answer.error?.code)).toEqual([
      "42501",
      "42501",
      "42501",
    ]);
  }
});

it("lets her ask the fee of a kept card once, only when it is due", async () => {
  const x = await prepare();
  const kept = async (appointment: string, automatic = false) =>
    db.query(
      `insert into private.client_checkouts(business_id,service_id,request_id,fingerprint,network_key,
        account_id,rule,total,amount,occupied,expires_at,state,appointment_id,bound_client,method,livemode)
       values($1,$2,gen_random_uuid(),'f','n','acct_test',$5,4000,2000,
        tstzrange(now(),now()+interval '1 hour'),now(),'confirmed',$3,$4,'pm_x',true)`,
      [
        x.id,
        x.serviceId,
        appointment,
        x.clientId,
        JSON.stringify({ mode: "card_hold", delayDays: 0, automatic }),
      ],
    );
  const absent = await x.visit("no_show");
  const came = await x.visit();
  await kept(absent);
  await kept(came);
  const fees = async () =>
    (await x.book()).fees as unknown as {
      appointmentId: string;
      state: string;
      amount: number;
    }[];
  expect(await fees()).toMatchObject([
    { appointmentId: absent, state: "ask", amount: 2000 },
  ]);
  const ask = (visit: string) =>
    x.client
      .rpc("client_request_fee", {
        p_business_id: x.id,
        p_appointment_id: visit,
      })
      .throwOnError();
  expect((await ask(came)).data).toBe(false);
  expect((await ask(absent)).data).toBe(true);
  expect((await ask(absent)).data).toBe(false);
  expect(await fees()).toMatchObject([{ state: "asked" }]);
  await db.query(
    "update private.client_checkouts set fee_state='review' where appointment_id=$1",
    [absent],
  );
  expect(await fees()).toMatchObject([{ state: "review" }]);
  await db.query(
    "update private.client_checkouts set fee_state='paid' where appointment_id=$1",
    [absent],
  );
  expect(await fees()).toEqual([]);
});
