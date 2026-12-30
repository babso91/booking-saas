import { createHash, randomBytes, randomUUID } from "node:crypto";

import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";

import {
  GET as getBalance,
  POST as postBalance,
} from "@/app/api/client-hub/businesses/[businessId]/appointments/[appointmentId]/balance/route";
import { sessionCookieName } from "@/features/client-hub/data/session";
import {
  beginBalance,
  beginCheckout,
  consumeConnect,
  dispatchPayment,
} from "@/features/client-payments/stripe";

import {
  anonClient,
  bookingClient,
  createBusiness,
  createProfessional,
  createService,
  dateInDays,
  db,
  env,
  everyDay,
  randomIp,
  setWeeklyHours,
} from "./support/fixtures";

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => admin,
}));
const admin = bookingClient();
process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
process.env.NEXT_PUBLIC_SUPABASE_URL = env.apiUrl;
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = env.anonKey;
const PRICE = 6500;

async function shop() {
  const owner = await createProfessional("full-payment");
  const { id, slug } = await createBusiness(owner.userId, { timezone: "UTC" });
  const serviceId = await createService(id, { priceCents: PRICE });
  await setWeeklyHours(id, everyDay(["08:00", "18:00"]));
  const account = "acct_" + randomUUID().replaceAll("-", "");
  await db.query("insert into private.connect_accounts values ($1,$2,true)", [
    id,
    account,
  ]);
  const rule = async (value: object, service = serviceId) =>
    (
      await owner.client
        .rpc("client_payment_rule", {
          p_business_id: id,
          p_service_id: service,
          p_rule: value as never,
        })
        .throwOnError()
    ).data as { revision: string; label: string };
  const event = (
    kind: "checkout" | "balance",
    ref: string,
    intent: string,
    amount: number,
    livemode = true,
  ) => ({
    id: "evt_" + randomUUID(),
    account,
    livemode,
    type: "payment_intent.succeeded",
    data: {
      object: {
        id: intent,
        object: "payment_intent",
        metadata: { [kind]: ref },
        status: "succeeded",
        amount,
        amount_received: amount,
        application_fee_amount: Math.round(amount / 200),
        currency: "eur",
      },
    },
  });
  /** A visit booked and paid online at `cents`, as Stripe confirms it. */
  const booked = async (revision: string, cents: number) => {
    const email = `lou-${randomUUID().slice(0, 8)}@client.test`;
    const booking = {
      requestId: randomUUID(),
      serviceId,
      slug,
      firstName: "Lou",
      email,
      startsAt: dateInDays(7) + "T10:00:00Z",
      optionChoiceIds: [],
    };
    const intent = "pi_" + randomUUID().replaceAll("-", "");
    const held = await beginCheckout(
      admin,
      { booking, revision, accepted: true, acceptedCents: cents },
      randomIp(),
      async () => ({ id: intent, client_secret: "fake" }),
    );
    expect(
      await consumeConnect(
        admin,
        event("checkout", held.checkoutId, intent, cents),
      ),
    ).toBe("confirmed");
    const { rows } = await db.query<{ id: string; client_id: string }>(
      "select id,client_id from public.appointments where business_id=$1",
      [id],
    );
    const visit = rows[0]!;
    return {
      visit: visit.id,
      intent,
      ...(await hub(email, visit.client_id)),
      begin: () =>
        db.query(
          "update public.appointments set starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour' where id=$1",
          [visit.id],
        ),
    };
  };
  const hub = async (email: string, clientId?: string) => {
    const token = randomBytes(32).toString("hex");
    if (clientId)
      await db.query(
        "insert into public.client_hub_access(business_id,client_id,email,granted_by) values($1,$2,$3,$4)",
        [id, clientId, email, owner.userId],
      );
    const {
      rows: [known],
    } = await db.query<{ id: string }>(
      "insert into private.client_hub_accounts(email) values($1) returning id",
      [email],
    );
    const {
      rows: [session],
    } = await db.query<{ id: string }>(
      `insert into private.client_hub_sessions(account_id,token_hash,created_at,expires_at,last_seen_at)
       values($1,$2,now(),now()+interval '1 day',now()) returning id`,
      [known!.id, createHash("sha256").update(token).digest("hex")],
    );
    return { token, cookie: `${sessionCookieName(session!.id)}=${token}` };
  };
  const cancel = async (visit: string, forCustomer: boolean) => {
    const {
      rows: [a],
    } = await db.query<{ version: number }>(
      "select version from public.appointments where id=$1",
      [visit],
    );
    const at = {
      p_business_id: id,
      p_appointment_id: visit,
      p_expected_version: a!.version,
    };
    await (
      forCustomer
        ? owner.client.rpc("agenda_cancel_for_client", at)
        : owner.client.rpc("agenda_set_appointment_status", {
            ...at,
            p_status: "cancelled",
          })
    ).throwOnError();
  };
  const status = async (visit: string, value: "no_show" | "completed") => {
    const {
      rows: [a],
    } = await db.query<{ version: number }>(
      "select version from public.appointments where id=$1",
      [visit],
    );
    await owner.client
      .rpc("agenda_set_appointment_status", {
        p_business_id: id,
        p_appointment_id: visit,
        p_expected_version: a!.version,
        p_status: value,
      })
      .throwOnError();
  };
  const lead = (minutes: number | null) =>
    db.query(
      "update public.business_settings set cancellation_lead_minutes=$2 where business_id=$1",
      [id, minutes],
    );
  /** What was paid online for it, as the professional reads it. */
  const money = async (visit?: string) =>
    (
      await owner.client
        .rpc("client_online_money", {
          p_business_id: id,
          p_appointment_id: visit,
        })
        .throwOnError()
    ).data as Record<string, unknown>[];
  return {
    owner,
    id,
    serviceId,
    account,
    rule,
    event,
    booked,
    hub,
    cancel,
    status,
    lead,
    money,
  };
}
type Shop = Awaited<ReturnType<typeof shop>>;

const context = (businessId: string, appointmentId: string) => ({
  params: Promise.resolve({ businessId, appointmentId }),
});
const url = "http://localhost:3000/api/client-hub/balance";
async function left(x: Shop, visit: string, cookie: string) {
  const answer = await getBalance(
    new NextRequest(url, { headers: { cookie } }),
    context(x.id, visit),
  );
  return { status: answer.status, data: (await answer.json()).data };
}
const pay = (x: Shop, visit: string, token: string, cents: number) => {
  const send = vi.fn(async (_account: string, _path: string, key: string) => ({
    id: "pi_" + key.replaceAll(/[^A-Za-z0-9]/g, ""),
    client_secret: "fake",
  }));
  return {
    send,
    opened: beginBalance(admin, token, x.id, visit, cents, send),
  };
};
/** Stripe's signed word on a refund of this payment. */
const refundEvent = (
  x: Shop,
  of: string,
  refund: {
    id: string;
    amount: number;
    status: string;
    metadata?: { client_payment: string };
  },
) =>
  consumeConnect(admin, {
    id: "evt_" + randomUUID(),
    account: x.account,
    livemode: true,
    type: refund.status === "failed" ? "refund.failed" : "refund.updated",
    data: {
      object: {
        ...refund,
        object: "refund",
        payment_intent: of,
        currency: "eur",
      },
    },
  });
const intentOf = (paymentId: string) =>
  "pi_" + paymentId.replaceAll("-", "") + "balance";
const due = async (x: Shop, visit: string) =>
  (
    await db.query<{ due: number }>(
      "select due from private.money_due($1,$2)",
      [x.id, visit],
    )
  ).rows[0]?.due;

const deposit = {
  mode: "deposit",
  label: "acompte",
  unit: "percent",
  value: 30,
  balanceOnline: true,
};
const DEPOSIT = 1950;
const REST = PRICE - DEPOSIT;

it("takes the whole price when booking: nothing is left, and its receipt says so", async () => {
  const x = await shop();
  const { revision } = await x.rule({
    mode: "deposit",
    label: "total",
    unit: "percent",
    value: 100,
    keepLate: 30,
  });
  const { visit, begin, cookie } = await x.booked(revision, PRICE);
  await begin();
  expect(await due(x, visit)).toBe(0);
  expect((await left(x, visit, cookie)).data.dueCents).toBeNull();
  const { rows } = await db.query(
    "select payload->>'advanceLabel' as label,(payload->>'advance')::int as paid from private.client_documents where appointment_id=$1",
    [visit],
  );
  expect(rows).toEqual([{ label: "total", paid: PRICE }]);
  // "The whole price" can only be the whole price, with no rest to pay.
  for (const wrong of [
    { value: 50 },
    { balanceOnline: true },
    // Never guessed, and in time all of it goes back.
    { keepLate: undefined },
    { keepOnTime: 10 },
  ])
    await expect(
      x.rule({
        mode: "deposit",
        label: "total",
        unit: "percent",
        value: 100,
        keepLate: 30,
        ...wrong,
      }),
    ).rejects.toBeTruthy();
});

it("puts one rule on every service that can carry it, for its owner only", async () => {
  const x = await shop();
  const cheap = await createService(x.id, { priceCents: 1000 });
  const all = (client: Shop["owner"]["client"], rule: object) =>
    client.rpc("client_payment_rule_all", {
      p_business_id: x.id,
      p_rule: rule as never,
    });
  const fixed = {
    mode: "deposit",
    label: "acompte",
    unit: "cents",
    value: 2000,
  };
  const other = await createProfessional("other");
  for (const client of [other.client, anonClient()])
    expect((await all(client, fixed)).error?.code).toBe("42501");
  expect((await all(x.owner.client, fixed).throwOnError()).data).toEqual({
    applied: 1,
    skipped: [cheap],
  });
  const revisions = async () =>
    (
      await db.query(
        "select service_id,revision from private.client_payment_rules where business_id=$1 order by 1",
        [x.id],
      )
    ).rows;
  const before = await revisions();
  expect(before).toHaveLength(1);
  // Saved again unchanged: whoever is paying right now is not refused.
  await all(x.owner.client, fixed).throwOnError();
  expect(await revisions()).toEqual(before);
  await all(x.owner.client, { ...fixed, value: 1000 }).throwOnError();
  const after = await revisions();
  expect(after).toHaveLength(2);
  expect(after).not.toContainEqual(before[0]);
  // All or nothing.
  expect(
    (await all(x.owner.client, { ...fixed, value: 900, label: "cadeau" }))
      .error,
  ).toBeTruthy();
  expect(await revisions()).toEqual(after);
  expect((await all(x.owner.client, {})).error).toBeTruthy();
  await all(x.owner.client, { mode: "none" }).throwOnError();
  expect(await revisions()).toEqual([]);
});

it("lets the customer pay the rest once the visit has begun, and counts it once", async () => {
  const x = await shop();
  const { revision } = await x.rule(deposit);
  const { visit, begin, token, cookie } = await x.booked(revision, DEPOSIT);
  expect((await left(x, visit, cookie)).data).toEqual({
    totalCents: PRICE,
    feeIfCancelled: null,
    dueCents: null,
    paidCents: 0,
    refunding: false,
    refundedCents: 0,
    refundedByHandCents: 0,
    ifCancelled: { refundCents: 0, keptCents: DEPOSIT },
  });
  await expect(pay(x, visit, token, REST).opened).rejects.toMatchObject({
    code: "stale_payment",
  });
  await begin();
  expect((await left(x, visit, cookie)).data.dueCents).toBe(REST);
  // A home visit: its travel fee is part of the total, and of the rest.
  const travel = (cents: number) =>
    db.query(
      "update public.appointments set travel_fee_cents_snapshot=$2 where id=$1",
      [visit, cents],
    );
  await travel(500);
  expect((await left(x, visit, cookie)).data).toMatchObject({
    totalCents: PRICE + 500,
    dueCents: REST + 500,
  });
  await travel(0);
  await expect(pay(x, visit, token, REST - 1).opened).rejects.toMatchObject({
    code: "stale_payment",
  });
  // Somebody else's space neither sees nor pays it.
  const stranger = await x.hub(`x-${randomUUID().slice(0, 8)}@client.test`);
  expect((await left(x, visit, stranger.cookie)).status).toBe(404);
  await expect(
    pay(x, visit, stranger.token, REST).opened,
  ).rejects.toMatchObject({ code: "client_hub_not_found" });

  const first = pay(x, visit, token, REST);
  const { paymentId } = await first.opened;
  expect(first.send).toHaveBeenCalledWith(
    x.account,
    "payment_intents",
    paymentId + ":balance",
    expect.objectContaining({
      amount: String(REST),
      application_fee_amount: String(Math.round(REST / 200)),
      "metadata[balance]": paymentId,
    }),
  );
  // Tapped twice: the same payment, not a second one.
  expect((await pay(x, visit, token, REST).opened).paymentId).toBe(paymentId);

  const e = x.event("balance", paymentId, intentOf(paymentId), REST);
  for (const forged of [
    { ...e, account: "acct_wrong" },
    { ...e, livemode: false },
    { ...e, data: { object: { ...e.data.object, amount_received: 50 } } },
    {
      ...e,
      data: { object: { ...e.data.object, application_fee_amount: REST } },
    },
    { ...e, data: { object: { ...e.data.object, id: "pi_other" } } },
  ])
    expect(await consumeConnect(admin, forged)).toBe("ignored");
  expect(await due(x, visit)).toBe(REST);
  expect(
    await Promise.all([consumeConnect(admin, e), consumeConnect(admin, e)]),
  ).toEqual(["paid", "paid"]);
  expect(await due(x, visit)).toBe(0);
  expect((await left(x, visit, cookie)).data).toEqual({
    feeIfCancelled: null,
    totalCents: PRICE,
    dueCents: null,
    paidCents: REST,
    refunding: false,
    refundedCents: 0,
    refundedByHandCents: 0,
    ifCancelled: null,
  });
  const { rows } = await db.query(
    "select label,amount from private.money_in($1,'UTC') order by amount",
    [x.id],
  );
  expect(rows).toEqual([
    { label: "acompte", amount: DEPOSIT },
    { label: "balance", amount: REST },
  ]);
});

it("sends the money back when the visit was settled or cancelled meanwhile", async () => {
  for (const meanwhile of ["cash", "cancelled"]) {
    const x = await shop();
    const { revision } = await x.rule(deposit);
    const { visit, begin, token, cookie } = await x.booked(revision, DEPOSIT);
    await begin();
    const { paymentId } = await pay(x, visit, token, REST).opened;
    if (meanwhile === "cash")
      await x.owner.client
        .rpc("money_receive", {
          p_business_id: x.id,
          p_request_id: randomUUID(),
          p_kind: "received",
          p_amount: REST,
          p_method: "cash",
          p_appointment_id: visit,
          p_due: REST,
        })
        .throwOnError();
    else await x.cancel(visit, true);
    expect(
      await consumeConnect(
        admin,
        x.event("balance", paymentId, intentOf(paymentId), REST),
      ),
    ).toBe("refund_due");
    expect((await left(x, visit, cookie)).data.refunding).toBe(true);
    const send = vi.fn(async () => ({ id: "re_1", status: "succeeded" }));
    expect(await dispatchPayment(admin, send)).toBe(true);
    expect(send).toHaveBeenCalledWith(
      x.account,
      "refunds",
      paymentId + ":refund",
      expect.objectContaining({
        amount: String(REST),
        payment_intent: intentOf(paymentId),
      }),
    );
    expect(await dispatchPayment(admin, send)).toBe(false);
    expect((await left(x, visit, cookie)).data).toMatchObject({
      dueCents: null,
      paidCents: 0,
      refunding: false,
      refundedCents: REST,
    });
  }
});

it("asks nothing online when the professional did not choose it, and refuses another site", async () => {
  const x = await shop();
  const { revision } = await x.rule({ ...deposit, balanceOnline: false });
  const { visit, begin, token, cookie } = await x.booked(revision, DEPOSIT);
  await begin();
  expect((await left(x, visit, cookie)).data.dueCents).toBeNull();
  await expect(pay(x, visit, token, REST).opened).rejects.toMatchObject({
    code: "stale_payment",
  });
  const foreign = await postBalance(
    new NextRequest(url, {
      method: "POST",
      headers: {
        cookie,
        "content-type": "application/json",
        origin: "https://evil.example",
      },
      body: JSON.stringify({ acceptedCents: REST }),
    }),
    context(x.id, visit),
  );
  expect(foreign.status).toBe(403);
  for (const client of [anonClient(), x.owner.client])
    expect(
      (
        await client.rpc("client_hub_balance", {
          p_session_token: token,
          p_business_id: x.id,
          p_appointment_id: visit,
        })
      ).error?.code,
    ).toBe("42501");
});

/** The amounts Stripe is asked to give back, until nothing is left to do. */
async function refunds() {
  const sent: string[] = [];
  while (
    await dispatchPayment(admin, async (_account, path, _id, { amount }) => {
      sent.push(`${path} ${amount}`);
      return { id: "re_1", status: "succeeded" };
    })
  );
  return sent;
}
const WHOLE = {
  mode: "deposit",
  label: "total",
  unit: "percent",
  value: 100,
  keepLate: 30,
};
const KEPT = PRICE * 0.3;
/** Seven days ahead: in time up to a day before, too late with ten days. */
const TEN_DAYS = 14_400;

it.each([
  ["a deposit, the professional cancels", deposit, null, "pro", DEPOSIT],
  ["a deposit, cancelled in time", deposit, null, "customer", 0],
  [
    "a deposit given back in time",
    { ...deposit, keepOnTime: 0 },
    null,
    "customer",
    DEPOSIT,
  ],
  [
    "a part of a deposit in time",
    { ...deposit, keepOnTime: 50 },
    null,
    "customer",
    DEPOSIT / 2,
  ],
  [
    "a deposit cancelled too late",
    { ...deposit, keepOnTime: 0 },
    TEN_DAYS,
    "customer",
    0,
  ],
  ["the whole price, the professional cancels", WHOLE, TEN_DAYS, "pro", PRICE],
  ["the whole price, cancelled in time", WHOLE, null, "customer", PRICE],
  [
    "the whole price, cancelled too late",
    WHOLE,
    TEN_DAYS,
    "customer",
    PRICE - KEPT,
  ],
] as const)(
  "gives back what was agreed: %s",
  async (_name, terms, lead, who, back) => {
    const x = await shop();
    await x.lead(lead);
    const { revision } = await x.rule(terms);
    const paid = terms.label === "total" ? PRICE : DEPOSIT;
    const { visit, cookie } = await x.booked(revision, paid);
    // Both are told beforehand, and it is what happens.
    const [held] = await x.money(visit);
    expect(held).toMatchObject({ state: "held", amount: paid });
    if (who === "customer") {
      expect(held!.refundIfCustomerCancels).toBe(back);
      expect((await left(x, visit, cookie)).data.ifCancelled).toEqual({
        refundCents: back,
        keptCents: paid - back,
      });
    }
    await x.cancel(visit, who === "customer");
    expect((await left(x, visit, cookie)).data).toMatchObject({
      refunding: back > 0,
      ifCancelled: null,
    });
    expect(await x.money()).toHaveLength(back > 0 ? 1 : 0);
    expect(await refunds()).toEqual(back > 0 ? [`refunds ${back}`] : []);
    expect((await left(x, visit, cookie)).data).toMatchObject({
      refunding: false,
      refundedCents: back,
    });
    expect(
      (
        await db.query(
          "select kind,amount from private.money_in($1,'UTC') order by kind",
          [x.id],
        )
      ).rows,
    ).toEqual([
      { kind: "received", amount: paid },
      ...(back > 0 ? [{ kind: "returned", amount: back }] : []),
    ]);
  },
);

it("counts the delay from the original date when she moves her visit, from the new one when the professional does", async () => {
  const x = await shop();
  const { revision } = await x.rule(WHOLE);
  const { visit, token } = await x.booked(revision, PRICE);
  await db.query(
    "update public.business_settings set reschedule_lead_minutes=60 where business_id=$1",
    [x.id],
  );
  // Too late for the date booked, in time for those she moves to.
  await db.query(
    `update public.appointments set policy_snapshot=policy_snapshot||'{"cancellationLeadMinutes":${TEN_DAYS},"rescheduleLeadMinutes":60}' where id=$1`,
    [visit],
  );
  const version = async () =>
    (
      await db.query<{ version: number }>(
        "select version from public.appointments where id=$1",
        [visit],
      )
    ).rows[0]!.version;
  const move = async (days: number) =>
    admin
      .rpc("client_hub_reschedule_appointment", {
        p_session_token: token,
        p_business_id: x.id,
        p_appointment_id: visit,
        p_expected_version: await version(),
        p_request_id: randomUUID(),
        p_starts_at: dateInDays(days) + "T10:00:00Z",
      })
      .throwOnError();
  const back = async () => (await x.money(visit))[0]!.refundIfCustomerCancels;
  expect(await back()).toBe(PRICE - KEPT);
  await move(20);
  expect(await back()).toBe(PRICE - KEPT);
  await move(25);
  expect(await back()).toBe(PRICE - KEPT);
  await db.query(
    "update public.appointments set starts_at=starts_at+interval '1 day',ends_at=ends_at+interval '1 day' where id=$1",
    [visit],
  );
  expect(await back()).toBe(PRICE);
  // Brought forward: the date she really comes counts.
  await move(8);
  expect(await back()).toBe(PRICE - KEPT);
});

it("tells her the fee of a kept card before she cancels", async () => {
  const x = await shop();
  const { revision } = await x.rule(deposit);
  const { visit, cookie, begin } = await x.booked(revision, DEPOSIT);
  const fee = async () => (await left(x, visit, cookie)).data;
  expect(await fee()).toMatchObject({ feeIfCancelled: null });
  const card = (delayDays: number) =>
    db.query(
      `update private.client_checkouts set method='pm_test',paid_at=null,
       rule=jsonb_build_object('mode','card_hold','label','fee','delayDays',$2::int) where appointment_id=$1`,
      [visit, delayDays],
    );
  // Seven days ahead.
  await card(1);
  expect(await fee()).toMatchObject({ feeIfCancelled: 0, ifCancelled: null });
  await card(10);
  expect(await fee()).toMatchObject({ feeIfCancelled: DEPOSIT });
  await begin();
  expect(await fee()).toMatchObject({ feeIfCancelled: null });
});

it("follows the customer who cancels from her own space", async () => {
  const x = await shop();
  await x.lead(60);
  const { revision } = await x.rule({ ...deposit, keepOnTime: 40 });
  const { visit, token } = await x.booked(revision, DEPOSIT);
  await admin
    .rpc("client_hub_cancel_appointment", {
      p_session_token: token,
      p_business_id: x.id,
      p_appointment_id: visit,
      p_expected_version: 1,
      p_request_id: randomUUID(),
    })
    .throwOnError();
  expect(await refunds()).toEqual([`refunds ${DEPOSIT * 0.6}`]);
});

it.each([
  ["kept, its absence taken back in time", false, PRICE],
  ["given back", true, 0],
])("invoices a visit whose payment was %s", async (_name, back, advance) => {
  const x = await shop();
  await x.owner.client
    .rpc("receipt_profile", {
      p_business_id: x.id,
      p_profile: {
        verified: true,
        enabled: true,
        name: "Atelier EI",
        siren: "000000000",
        address: "Lyon",
        details: "Entreprise individuelle",
        vatRateBps: 0,
      },
    })
    .throwOnError();
  const { revision } = await x.rule(WHOLE);
  const { visit, intent, begin } = await x.booked(revision, PRICE);
  await begin();
  if (back)
    await refundEvent(x, intent, {
      id: "re_hand",
      amount: PRICE,
      status: "succeeded",
    });
  else await x.status(visit, "no_show");
  await x.status(visit, "completed");
  const { rows } = await db.query(
    "select payload->'advance' as advance from private.client_documents where appointment_id=$1 and kind='visit'",
    [visit],
  );
  expect(rows).toEqual([{ advance }]);
});

it("leaves a day to take back an absence marked by mistake", async () => {
  const x = await shop();
  const { revision } = await x.rule(WHOLE);
  const { visit, intent, begin, cookie } = await x.booked(revision, PRICE);
  await begin();
  expect((await x.money(visit))[0]!.refundIfAbsent).toBe(PRICE - KEPT);
  await x.status(visit, "no_show");
  expect((await left(x, visit, cookie)).data.refunding).toBe(true);
  expect(await refunds()).toEqual([]);
  await x.status(visit, "completed");
  expect((await left(x, visit, cookie)).data.refunding).toBe(false);
  expect(await due(x, visit)).toBe(0);
  await db.query(
    "update public.appointments set status='no_show' where id=$1",
    [visit],
  );
  await db.query(
    "update private.client_checkouts set refund_after=now() where appointment_id=$1",
    [visit],
  );
  // Done after all, once the money left: only what was kept is paid, also
  // while Stripe holds the refund, or gave it up.
  await dispatchPayment(admin, async () => ({ id: "re_1", status: "pending" }));
  await x.status(visit, "completed");
  expect(await due(x, visit)).toBe(PRICE - KEPT);
  for (const [status, answer] of [
    ["failed", "review"],
    ["succeeded", "refunded"],
  ] as const) {
    expect(
      await refundEvent(x, intent, {
        id: status === "failed" ? "re_1" : "re_hand",
        amount: PRICE - KEPT,
        status,
      }),
    ).toBe(answer);
    expect(await due(x, visit)).toBe(PRICE - KEPT);
  }
});

it("waits with Stripe for a refund whose answer was lost, instead of asking for it by hand", async () => {
  const x = await shop();
  const { revision } = await x.rule(deposit);
  const { visit, intent, begin, token } = await x.booked(revision, DEPOSIT);
  await begin();
  const { paymentId } = await pay(x, visit, token, REST).opened;
  await consumeConnect(
    admin,
    x.event("balance", paymentId, intentOf(paymentId), REST),
  );
  await x.cancel(visit, false);
  const [held, rest] = [
    { of: intent, amount: DEPOSIT, id: "re_1" },
    { of: intentOf(paymentId), amount: REST, id: "re_2" },
  ];
  const ids = Object.fromEntries(
    (await x.money(visit)).map((m) => [m.label, m.id as string]),
  );
  const pending = (what: typeof held, sentFor: string) =>
    refundEvent(x, what.of, {
      id: what.id,
      amount: what.amount,
      status: "pending",
      metadata: { client_payment: sentFor },
    });
  const lost = async () => {
    throw new Error("timeout");
  };
  // The deposit: its event comes after the lost answer; the rest: before.
  expect(await dispatchPayment(admin, lost)).toBe(true);
  expect((await x.money(visit)).map((m) => m.state).sort()).toEqual([
    "refunding",
    "review",
  ]);
  expect(await pending(held!, ids.balance!)).toBe("ignored");
  expect(await pending(held!, ids.acompte!)).toBe("waiting");
  expect(
    await dispatchPayment(admin, async () => {
      expect(await pending(rest!, ids.balance!)).toBe("waiting");
      return lost();
    }),
  ).toBe(true);
  expect(await x.money(visit)).toMatchObject([
    { state: "refunding", waiting: true },
    { state: "refunding", waiting: true },
  ]);
  expect(await refunds()).toEqual([]);
  for (const what of [held!, rest!]) {
    const { data } = await x.owner.client.rpc("client_refund_given", {
      p_business_id: x.id,
      p_id: what === held ? ids.acompte! : ids.balance!,
      p_method: "cash",
    });
    expect(data).toBe(false);
    expect(
      await refundEvent(x, what.of, {
        id: what.id,
        amount: what.amount,
        status: "succeeded",
      }),
    ).toBe("refunded");
  }
  expect(await x.money()).toEqual([]);
});

/** Its deposit and its rest, both paid online. */
async function paidTwice(x: Shop) {
  const { revision } = await x.rule(deposit);
  const booked = await x.booked(revision, DEPOSIT);
  await booked.begin();
  const { paymentId } = await pay(x, booked.visit, booked.token, REST).opened;
  const rest = intentOf(paymentId);
  await consumeConnect(admin, x.event("balance", paymentId, rest, REST));
  return {
    ...booked,
    parts: [
      { of: booked.intent, amount: DEPOSIT, id: "re_hand" },
      { of: rest, amount: REST, id: "re_hand2" },
    ],
  };
}

it("counts a whole refund made from Stripe where only a part was planned", async () => {
  const x = await shop();
  const { revision } = await x.rule(WHOLE);
  const { visit, intent, begin } = await x.booked(revision, PRICE);
  await begin();
  await x.status(visit, "no_show");
  expect(await x.money(visit)).toMatchObject([
    { state: "refunding", refundCents: PRICE - KEPT },
  ]);
  const word = (status: string) =>
    refundEvent(x, intent, { id: "re_hand", amount: PRICE, status });
  expect(await word("pending")).toBe("waiting");
  expect(await word("succeeded")).toBe("refunded");
  await db.query(
    "update private.client_checkouts set refund_after=now() where appointment_id=$1",
    [visit],
  );
  expect(await refunds()).toEqual([]);
  expect(await x.money(visit)).toMatchObject([
    { state: "refunded", refundCents: PRICE },
  ]);
  // Marked by mistake: nothing was kept, all of it is due again.
  await x.status(visit, "completed");
  expect(await due(x, visit)).toBe(PRICE);
});

it("waits for a refund made from Stripe and held there, and never makes it again", async () => {
  const x = await shop();
  const { visit, parts, cookie } = await paidTwice(x);
  const word = async (status: string) => {
    const answers = [];
    for (const { of, ...refund } of parts)
      answers.push(await refundEvent(x, of, { ...refund, status }));
    return answers;
  };
  expect(await word("pending")).toEqual(["waiting", "waiting"]);
  expect(await word("pending")).toEqual(["ignored", "ignored"]);
  await x.cancel(visit, false);
  expect(await refunds()).toEqual([]);
  expect(await x.money(visit)).toMatchObject([
    { state: "refunding", waiting: true },
    { state: "refunding", waiting: true },
  ]);
  // Given up by Stripe: still owed, the visit is cancelled.
  expect(await word("failed")).toEqual(["review", "review"]);
  expect(await word("pending")).toEqual(["ignored", "ignored"]);
  expect(await word("succeeded")).toEqual(["ignored", "ignored"]);
  // Tried again by hand, held again: no longer to be handed over.
  for (const part of parts) part.id += "b";
  expect(await word("pending")).toEqual(["waiting", "waiting"]);
  for (const { id } of await x.money(visit))
    expect(
      (
        await x.owner.client.rpc("client_refund_given", {
          p_business_id: x.id,
          p_id: id as string,
          p_method: "cash",
        })
      ).data,
    ).toBe(false);
  expect(await word("succeeded")).toEqual(["refunded", "refunded"]);
  expect(await refunds()).toEqual([]);
  expect((await left(x, visit, cookie)).data).toMatchObject({
    refunding: false,
    refundedCents: PRICE,
  });
});

it("holds the payment again when a refund made from Stripe fails and the visit stands", async () => {
  const x = await shop();
  const { visit, parts } = await paidTwice(x);
  const word = async (status: string) => {
    for (const { of, ...refund } of parts)
      await refundEvent(x, of, { ...refund, status });
  };
  await word("pending");
  await word("failed");
  // Repeated late: it changes nothing.
  await word("pending");
  await word("succeeded");
  expect(await x.money(visit)).toMatchObject([
    { state: "held", refundCents: null },
    { state: "held", refundCents: null },
  ]);
  expect(await due(x, visit)).toBe(0);
  await x.cancel(visit, false);
  expect((await refunds()).sort()).toEqual(
    [`refunds ${DEPOSIT}`, `refunds ${REST}`].sort(),
  );
  expect(await x.money()).toEqual([]);
});

it("does not return again what was returned from Stripe before the cancellation", async () => {
  const x = await shop();
  const { revision } = await x.rule(deposit);
  const { visit, intent, begin, token, cookie } = await x.booked(
    revision,
    DEPOSIT,
  );
  await begin();
  const { paymentId } = await pay(x, visit, token, REST).opened;
  await consumeConnect(
    admin,
    x.event("balance", paymentId, intentOf(paymentId), REST),
  );
  for (const [of, amount] of [
    [intent, DEPOSIT],
    [intentOf(paymentId), REST],
  ] as const)
    expect(
      await refundEvent(x, of, {
        id: "re_" + amount,
        amount,
        status: "succeeded",
      }),
    ).toBe("refunded");
  await x.cancel(visit, false);
  expect(await refunds()).toEqual([]);
  expect((await left(x, visit, cookie)).data).toMatchObject({
    refunding: false,
    refundedCents: PRICE,
  });
});

it("shows a refund Stripe would not make, and asks for the terms again when the delay changes", async () => {
  const x = await shop();
  const { revision } = await x.rule(deposit);
  const { visit } = await x.booked(revision, DEPOSIT);
  await x.lead(120);
  const again = await x.owner.client
    .rpc("client_payment_rule", {
      p_business_id: x.id,
      p_service_id: x.serviceId,
    })
    .throwOnError();
  expect((again.data as { revision: string }).revision).not.toBe(revision);
  await x.cancel(visit, false);
  await dispatchPayment(admin, async () => ({ id: "re_1", status: "failed" }));
  expect(await x.money()).toMatchObject([
    { appointmentId: visit, state: "review", refundCents: DEPOSIT },
  ]);
  expect(await refunds()).toEqual([]);
  const other = await createProfessional("other");
  for (const client of [other.client, anonClient()]) {
    expect(
      (await client.rpc("client_online_money", { p_business_id: x.id })).error
        ?.code,
    ).toBe("42501");
    expect(
      (
        await client.rpc("agenda_cancel_for_client", {
          p_business_id: x.id,
          p_appointment_id: visit,
          p_expected_version: 1,
        })
      ).error,
    ).toBeTruthy();
  }
});

it("leaves a refund to Stripe while the balance is short, and believes only its signed word", async () => {
  const x = await shop();
  const { revision } = await x.rule(deposit);
  const { visit, intent, begin, token, cookie } = await x.booked(
    revision,
    DEPOSIT,
  );
  await begin();
  const { paymentId } = await pay(x, visit, token, REST).opened;
  await consumeConnect(
    admin,
    x.event("balance", paymentId, intentOf(paymentId), REST),
  );
  await x.cancel(visit, false);
  /** Stripe's word on a refund; by hand from its own pages: no metadata. */
  const word = (
    status: string,
    id: string,
    of: string,
    amount: number,
    account = x.account,
  ) =>
    consumeConnect(admin, {
      id: "evt_" + randomUUID(),
      account,
      livemode: true,
      type: status === "failed" ? "refund.failed" : "refund.updated",
      data: {
        object: {
          id,
          object: "refund",
          payment_intent: of,
          amount,
          currency: "eur",
          status,
        },
      },
    });
  const states = async () =>
    (await x.money(visit))
      .map((m) => `${m.label} ${m.state}${m.waiting ? " waiting" : ""}`)
      .sort();
  const returned = async () =>
    (
      await db.query<{ amount: number }>(
        "select amount from private.money_in($1,'UTC') where kind='returned' order by amount",
        [x.id],
      )
    ).rows.map((row) => row.amount);

  let made = 0;
  const later = async () => ({ id: `re_${(made += 1)}`, status: "pending" });
  while (await dispatchPayment(admin, later));
  expect(made).toBe(2);
  expect(await states()).toEqual([
    "acompte refunding waiting",
    "balance refunding waiting",
  ]);
  // Weeks may pass: never sent twice, never handed over to be paid by hand.
  for (const table of ["client_checkouts", "client_balance_payments"])
    await db.query(
      `update private.${table} set first_attempt=now()-interval '20 days',leased_until=now()-interval '20 days' where business_id=$1`,
      [x.id],
    );
  expect(await refunds()).toEqual([]);
  expect((await states()).every((state) => state.endsWith("waiting"))).toBe(
    true,
  );
  expect(await returned()).toEqual([]);

  expect(await word("succeeded", "re_1", intent, DEPOSIT, "acct_wrong")).toBe(
    "ignored",
  );
  expect(await word("succeeded", "re_1", intent, DEPOSIT - 1)).toBe("ignored");
  expect(await word("pending", "re_1", intent, DEPOSIT)).toBe("ignored");
  expect(await word("succeeded", "re_1", intent, DEPOSIT)).toBe("refunded");
  expect(await word("succeeded", "re_1", intent, DEPOSIT)).toBe("ignored");
  expect(await word("succeeded", "re_2", intentOf(paymentId), REST)).toBe(
    "refunded",
  );
  expect((await left(x, visit, cookie)).data).toMatchObject({
    refunding: false,
    refundedCents: PRICE,
  });
  expect(await returned()).toEqual([DEPOSIT, REST]);

  // The card is gone: the money came back to the professional, still owed.
  for (const [id, of, amount] of [
    ["re_1", intent, DEPOSIT],
    ["re_2", intentOf(paymentId), REST],
  ] as const) {
    expect(await word("failed", "re_other", of, amount)).toBe("ignored");
    expect(await word("failed", id, of, amount)).toBe("review");
    expect(await word("succeeded", id, of, amount)).toBe("ignored");
  }
  expect(await states()).toEqual(["acompte review", "balance review"]);
  expect(await returned()).toEqual([]);
  // Then given back by hand from Stripe: seen too.
  expect(await word("succeeded", "re_hand", intent, DEPOSIT)).toBe("refunded");
  expect(await word("succeeded", "re_hand2", intentOf(paymentId), REST)).toBe(
    "refunded",
  );
  expect(await x.money()).toEqual([]);
  expect(
    (
      await x.owner.client.rpc("client_refund_event", {
        p_account: x.account,
        p_object: {},
      })
    ).error?.code,
  ).toBe("42501");
});

it("closes a refund Stripe gave up once it was handed over, and never asks for it again", async () => {
  const x = await shop();
  const { revision } = await x.rule(deposit);
  const { visit, intent, begin, token, cookie } = await x.booked(
    revision,
    DEPOSIT,
  );
  await begin();
  const { paymentId } = await pay(x, visit, token, REST).opened;
  await consumeConnect(
    admin,
    x.event("balance", paymentId, intentOf(paymentId), REST),
  );
  const given = (id: unknown, method: string, client = x.owner.client) =>
    client.rpc("client_refund_given", {
      p_business_id: x.id,
      p_id: id as string,
      p_method: method,
    });
  const ids = async () =>
    Object.fromEntries((await x.money(visit)).map((m) => [m.label, m.id]));
  // Still held, then on its way: nothing to hand over.
  expect((await given((await ids()).acompte, "cash")).data).toBe(false);
  await x.cancel(visit, false);
  const { acompte, balance } = await ids();
  expect((await given(acompte, "cash")).data).toBe(false);
  let made = 0;
  while (
    await dispatchPayment(admin, async () => ({
      id: `re_${(made += 1)}`,
      status: "failed",
    }))
  );
  expect(await x.money()).toMatchObject([
    { state: "review" },
    { state: "review" },
  ]);

  const other = await createProfessional("other");
  const helper = await createProfessional("helper");
  await db.query(
    "insert into public.business_members(business_id,user_id,role) values($1,$2,'admin')",
    [x.id, helper.userId],
  );
  for (const client of [other.client, helper.client, anonClient()])
    expect((await given(acompte, "cash", client)).error?.code).toBe("42501");
  expect((await given(acompte, "gift")).error).toBeTruthy();
  expect((await given(acompte, null as never)).error?.message).toBe(
    "invalid_input",
  );
  // Another business's owner, naming her own business: not hers to close.
  const elsewhere = await shop();
  expect(
    (
      await elsewhere.owner.client.rpc("client_refund_given", {
        p_business_id: elsewhere.id,
        p_id: acompte as string,
        p_method: "cash",
      })
    ).data,
  ).toBe(false);

  expect((await given(acompte, "cash")).data).toBe(true);
  expect((await given(acompte, "cash")).data).toBe(false);
  expect((await left(x, visit, cookie)).data).toMatchObject({
    refunding: true,
    refundedCents: DEPOSIT,
    refundedByHandCents: DEPOSIT,
  });
  expect((await given(balance, "transfer")).data).toBe(true);
  expect(await x.money()).toEqual([]);
  expect((await left(x, visit, cookie)).data).toMatchObject({
    refunding: false,
    refundedCents: PRICE,
    refundedByHandCents: PRICE,
  });
  // Stripe repeats that its own attempt failed: it stays settled.
  for (const [id, of, amount] of [
    ["re_1", intent, DEPOSIT],
    ["re_2", intentOf(paymentId), REST],
  ] as const)
    expect(
      await consumeConnect(admin, {
        id: "evt_" + randomUUID(),
        account: x.account,
        livemode: true,
        type: "refund.failed",
        data: {
          object: {
            id,
            object: "refund",
            payment_intent: of,
            amount,
            currency: "eur",
            status: "failed",
          },
        },
      }),
    ).toBe("ignored");
  expect(await x.money()).toEqual([]);
  expect(await refunds()).toEqual([]);
  const { rows } = await db.query(
    "select kind,amount,method from private.money_in($1,'UTC') order by kind,amount",
    [x.id],
  );
  expect(rows).toEqual([
    { kind: "received", amount: DEPOSIT, method: "online" },
    { kind: "received", amount: REST, method: "online" },
    { kind: "returned", amount: DEPOSIT, method: "cash" },
    { kind: "returned", amount: REST, method: "transfer" },
  ]);
});

it("accepts Stripe's event before its answer", async () => {
  const x = await shop();
  const { revision } = await x.rule(deposit);
  const { visit, intent } = await x.booked(revision, DEPOSIT);
  await x.cancel(visit, false);
  expect(
    await dispatchPayment(admin, async () => {
      await consumeConnect(admin, {
        id: "evt_" + randomUUID(),
        account: x.account,
        livemode: true,
        type: "refund.created",
        data: {
          object: {
            id: "re_fast",
            object: "refund",
            payment_intent: intent,
            amount: DEPOSIT,
            currency: "eur",
            status: "succeeded",
          },
        },
      });
      return { id: "re_fast", status: "succeeded" };
    }),
  ).toBe(true);
  expect(await x.money(visit)).toMatchObject([{ state: "refunded" }]);
});
