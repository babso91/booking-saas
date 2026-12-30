import { GET as getPolicy } from "@/app/api/client-payments/policy/route";
import { POST as getStatus } from "@/app/api/client-payments/status/route";
import { randomUUID } from "node:crypto";
import { it, expect, vi } from "vitest";
import { createPublicBooking } from "@/features/appointments/data/public-booking";
import { onlineMoneySchema } from "@/features/client-payments/contracts";
import {
  beginCheckout,
  consumeConnect,
  dispatchPayment,
  releaseCheckout,
} from "@/features/client-payments/stripe";
import { runEmailOutbox } from "@/features/notifications/data/worker";
import { claimedEmailSchema } from "@/features/notifications/schemas/claimed-email";
import {
  anonClient,
  bookingClient,
  createBusiness,
  createClientRecord,
  createProfessional,
  createService,
  dateInDays,
  db,
  everyDay,
  randomIp,
  setWeeklyHours,
} from "./support/fixtures";

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => admin,
}));
const kick = vi.hoisted(() => vi.fn());
vi.mock("@/features/notifications/data/kick", () => ({
  kickEmailOutbox: kick,
}));
const admin = bookingClient();
async function prepare(card = false, automatic = false, delayDays = 0) {
  const owner = await createProfessional("connect");
  const { id, slug } = await createBusiness(owner.userId, {
    timezone: "UTC",
    settings: { buffer_minutes: 15 },
  });
  const serviceId = await createService(id);
  await setWeeklyHours(id, everyDay(["08:00", "18:00"]));
  const account = "acct_" + randomUUID().replaceAll("-", "");
  await db.query("insert into private.connect_accounts values ($1,$2,true)", [
    id,
    account,
  ]);
  const args = { p_business_id: id, p_service_id: serviceId };
  const rule = card
    ? {
        mode: "card_hold",
        label: "fee",
        unit: "cents",
        value: 1200,
        delayDays,
        automatic,
      }
    : {
        mode: "deposit",
        label: "arrhes",
        unit: "percent",
        value: 25,
        automatic: false,
        delayDays: 0,
      };
  const { data } = await owner.client
    .rpc("client_payment_rule", { ...args, p_rule: rule })
    .throwOnError();
  const { revision } = data as { revision: string };
  const day = dateInDays(7);
  const booking = {
    requestId: randomUUID(),
    serviceId,
    slug,
    firstName: "Lou",
    email: "lou@test.local",
    startsAt: day + "T10:00:00Z",
    optionChoiceIds: [],
  };
  const ip = randomIp();
  const acceptedCents = card ? 1200 : 1625;
  const input = { booking, revision, accepted: true as const, acceptedCents };
  const send = vi.fn(async (_account: string, path: string) => ({
    id: path === "customers" ? "cus_local" : card ? "seti_local" : "pi_local",
    client_secret: "fake",
  }));
  const start = () => beginCheckout(admin, input, ip, send);
  const slots = async () =>
    (
      await anonClient()
        .rpc("get_available_slots", {
          p_date: day,
          p_service_id: serviceId,
          p_slug: slug,
        })
        .throwOnError()
    ).data?.map(
      (s) =>
        new Date(s.starts_at).getUTCHours() +
        ":" +
        new Date(s.starts_at).getUTCMinutes(),
    );
  const event = (checkout: string) => ({
    id: "evt_" + randomUUID(),
    account,
    livemode: false,
    type: card ? "setup_intent.succeeded" : "payment_intent.succeeded",
    data: {
      object: {
        id: card ? "seti_local" : "pi_local",
        object: card ? "setup_intent" : "payment_intent",
        metadata: { checkout },
        status: "succeeded",
        customer: "cus_local",
        payment_method: "pm_test",
        usage: "off_session",
        amount: acceptedCents,
        amount_received: acceptedCents,
        application_fee_amount: Math.round(acceptedCents / 200),
        currency: "eur",
      },
    },
  });
  const appts = async () =>
    (
      await db.query(
        "select id from public.appointments where business_id=$1",
        [id],
      )
    ).rows;
  return {
    owner,
    id,
    booking,
    account,
    ip,
    input,
    start,
    slots,
    event,
    appts,
    send,
    args,
  };
}

it("blocks the old RPC, validates the amount, holds the slot with buffer, and commits once for the signed account", async () => {
  const x = await prepare();
  await expect(
    createPublicBooking(admin, x.booking, x.ip),
  ).rejects.toMatchObject({ code: "payment_required" });
  await expect(
    beginCheckout(admin, { ...x.input, acceptedCents: 50 }, x.ip, x.send),
  ).rejects.toMatchObject({ code: "quote_changed" });
  expect(x.send).not.toHaveBeenCalled();
  expect(await x.slots()).toContain("10:0");
  const h = await x.start();
  expect((await x.start()).checkoutId).toBe(h.checkoutId);
  expect(await x.appts()).toHaveLength(0);
  expect(await x.slots()).not.toContain("10:0");
  expect(await x.slots()).not.toContain("11:0");
  const e = x.event(h.checkoutId);
  expect(await consumeConnect(admin, { ...e, account: "acct_wrong" })).toBe(
    "ignored",
  );
  expect(
    await consumeConnect(admin, {
      ...e,
      data: { object: { ...e.data.object, amount_received: 1 } },
    }),
  ).toBe("ignored");
  for (const application_fee_amount of [-1, e.data.object.amount])
    expect(
      await consumeConnect(admin, {
        ...e,
        data: { object: { ...e.data.object, application_fee_amount } },
      }),
    ).toBe("ignored");
  expect(
    await Promise.all([consumeConnect(admin, e), consumeConnect(admin, e)]),
  ).toEqual(["confirmed", "confirmed"]);
  expect(await x.appts()).toHaveLength(1);
  const proof = await db.query(
    "select livemode from private.client_checkouts where id=$1",
    [h.checkoutId],
  );
  expect(proof.rows).toEqual([{ livemode: false }]);
  expect((await createPublicBooking(admin, x.booking, x.ip)).replayed).toBe(
    true,
  );
});

it("expires without a cron, refunds a late payment without displacing another booking", async () => {
  const x = await prepare();
  const h = await x.start();
  await db.query(
    "update private.client_checkouts set expires_at=now() where id=$1",
    [h.checkoutId],
  );
  expect(await x.slots()).toContain("10:0");
  expect(await consumeConnect(admin, x.event(h.checkoutId))).toBe("refund_due");
  const send = vi.fn(async () => ({ id: "re_1", status: "succeeded" }));
  expect(await dispatchPayment(admin, send)).toBe(true);
  expect(send).toHaveBeenCalledWith(
    x.account,
    "refunds",
    h.checkoutId + ":refund",
    expect.objectContaining({
      amount: "1625",
      payment_intent: "pi_local",
      refund_application_fee: "true",
    }),
  );
  expect(await x.appts()).toHaveLength(0);
  expect(await consumeConnect(admin, x.event(h.checkoutId))).toBe("refunded");
});

it("shows its owner a payment without a visit that Stripe would not return, and who to reach", async () => {
  const x = await prepare();
  const h = await x.start();
  await db.query(
    "update private.client_checkouts set expires_at=now() where id=$1",
    [h.checkoutId],
  );
  // The clock may pass between the payment and its signed event.
  expect(await dispatchPayment(admin, vi.fn())).toBe(false);
  expect(await consumeConnect(admin, x.event(h.checkoutId))).toBe("refund_due");
  const own = { p_business_id: x.id };
  const money = async () =>
    (await x.owner.client.rpc("client_online_money", own).throwOnError()).data;
  const row = {
    id: h.checkoutId,
    appointmentId: null,
    client: "Lou",
    contact: "lou@test.local",
    startsAt: expect.stringContaining("T10:00:00"),
    refundCents: 1625,
  };
  expect(await money()).toMatchObject([{ ...row, state: "refunding" }]);
  expect(onlineMoneySchema.safeParse(await money()).error).toBeUndefined();
  await dispatchPayment(admin, async () => ({ id: "re_1", status: "failed" }));
  expect(await money()).toMatchObject([{ ...row, state: "review" }]);
  const {
    rows: [kept],
  } = await db.query(
    "select booking from private.client_checkouts where id=$1",
    [h.checkoutId],
  );
  expect(Object.keys(kept.booking).sort()).toEqual([
    "email",
    "firstName",
    "startsAt",
  ]);
  expect(
    (
      await x.owner.client
        .rpc("client_refund_given", {
          ...own,
          p_id: h.checkoutId,
          p_method: "transfer",
        })
        .throwOnError()
    ).data,
  ).toBe(true);
  expect(await money()).toEqual([]);
  expect(
    (
      await db.query(
        "select booking from private.client_checkouts where id=$1",
        [h.checkoutId],
      )
    ).rows,
  ).toEqual([{ booking: null }]);
});

it("still books on terms agreed before a rule could say what is kept", async () => {
  const x = await prepare();
  const h = await x.start();
  await db.query(
    "update private.client_checkouts set rule=rule-'keepOnTime'-'keepLate' where id=$1",
    [h.checkoutId],
  );
  expect(await consumeConnect(admin, x.event(h.checkoutId))).toBe("confirmed");
});

it("takes the deposit on a promotion's price, and books that price once", async () => {
  const x = await prepare();
  await x.owner.client
    .rpc("promotion_create", {
      p_business_id: x.id,
      p_input: { kind: "offer", label: "Rentrée", percentOff: 20, quota: 1 },
    })
    .throwOnError();
  const { data } = await admin
    .rpc("offer_quote", {
      p_slug: x.booking.slug,
      p_service_id: x.booking.serviceId,
      p_option_choice_ids: [],
      p_starts_at: x.booking.startsAt,
      p_coupon: null as never,
      p_client_ip: x.ip,
    })
    .throwOnError();
  const quote = data as { quoteRef: string; totalCents: number };
  expect(quote.totalCents).toBe(5200);
  const booking = { ...x.booking, quoteRef: quote.quoteRef };
  const begin = (acceptedCents: number) =>
    beginCheckout(admin, { ...x.input, booking, acceptedCents }, x.ip, x.send);
  // 25 % of the full price is not what was quoted.
  await expect(begin(1625)).rejects.toMatchObject({ code: "quote_changed" });
  const { checkoutId } = await begin(1300);
  const paid = x.event(checkoutId);
  Object.assign(paid.data.object, { amount: 1300, amount_received: 1300 });
  expect(await consumeConnect(admin, paid)).toBe("confirmed");
  expect(
    (
      await db.query(
        `select a.price_cents_snapshot as price,m.total,m.deposit,m.due
         from public.appointments a,private.money_left(a.id,false) m where a.business_id=$1`,
        [x.id],
      )
    ).rows,
  ).toEqual([{ price: 5200, total: 5200, deposit: 1300, due: 3900 }]);
  expect(
    (
      await db.query(
        "select discount_cents as discount from private.promotion_consumptions where business_id=$1",
        [x.id],
      )
    ).rows,
  ).toEqual([{ discount: 1300 }]);
});

it("forgets who left without paying after an hour", async () => {
  const x = await prepare();
  const h = await x.start();
  const known = async () =>
    (
      await db.query(
        "select state,booking is not null as known from private.client_checkouts where id=$1",
        [h.checkoutId],
      )
    ).rows[0];
  const since = (minutes: number) =>
    db.query(
      "update private.client_checkouts set expires_at=now()-make_interval(mins=>$2) where id=$1",
      [h.checkoutId, minutes],
    );
  await since(0);
  await dispatchPayment(admin, vi.fn());
  expect(await known()).toEqual({ state: "expired", known: true });
  await since(61);
  await dispatchPayment(admin, vi.fn());
  expect(await known()).toEqual({ state: "expired", known: false });
});

it.each([true, false])(
  "charges an eligible absent client once, automatic=%s",
  async (automatic) => {
    const x = await prepare(true, automatic);
    const h = await x.start();
    const e = x.event(h.checkoutId);
    expect(
      await consumeConnect(admin, {
        ...e,
        data: { object: { ...e.data.object, customer: "cus_wrong" } },
      }),
    ).toBe("ignored");
    expect(await consumeConnect(admin, e)).toBe("confirmed");
    const send = vi.fn(async () => ({ id: "pi_fee", status: "succeeded" }));
    expect(await dispatchPayment(admin, send)).toBe(false);
    const id = (await x.appts())[0].id;
    await db.query(
      "update public.appointments set starts_at=starts_at-interval '10 days',ends_at=ends_at-interval '10 days',status='no_show' where id=$1",
      [id],
    );
    // By itself: only once a day has passed, a mistaken tap can be undone.
    expect(await dispatchPayment(admin, send)).toBe(false);
    if (automatic)
      await db.query(
        "update private.client_checkouts set fee_after=now() where id=$1",
        [h.checkoutId],
      );
    else {
      expect(
        (
          await x.owner.client
            .rpc("client_request_fee", {
              p_business_id: x.id,
              p_appointment_id: id,
            })
            .throwOnError()
        ).data,
      ).toBe(true);
    }
    await Promise.all([
      dispatchPayment(admin, send),
      dispatchPayment(admin, send),
    ]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      x.account,
      "payment_intents",
      h.checkoutId + ":fee",
      expect.objectContaining({
        payment_method: "pm_test",
        amount: "1200",
        application_fee_amount: "6",
      }),
    );
    // Given back from Stripe: « Ton argent » keeps both days.
    const refund = {
      id: "re_fee",
      object: "refund",
      payment_intent: "pi_fee",
      amount: 1200,
      currency: "eur",
      status: "succeeded",
    };
    expect(
      await consumeConnect(admin, {
        ...e,
        id: "evt_" + randomUUID(),
        type: "refund.created",
        data: { object: refund },
      }),
    ).toBe("refunded");
    expect(
      (
        await db.query(
          "select kind,amount,label from private.money_in($1,'UTC') order by kind",
          [x.id],
        )
      ).rows,
    ).toEqual([
      { kind: "received", amount: 1200, label: "fee" },
      { kind: "returned", amount: 1200, label: "fee" },
    ]);
    // Her card was closed since: the fee is the professional's again.
    expect(
      await consumeConnect(admin, {
        ...e,
        id: "evt_" + randomUUID(),
        type: "refund.failed",
        data: { object: { ...refund, status: "failed" } },
      }),
    ).toBe("held");
    expect(
      (await db.query("select kind from private.money_in($1,'UTC')", [x.id]))
        .rows,
    ).toEqual([{ kind: "received" }]);
    expect(await dispatchPayment(admin, send)).toBe(false);
  },
);

it("asks again for a fee when the absence it was asked for was taken back", async () => {
  const x = await cardKept(0, true);
  const status = (value: string, days = 0) =>
    db.query(
      "update public.appointments set starts_at=starts_at-make_interval(days=>$3),ends_at=ends_at-make_interval(days=>$3),status=$2 where id=$1",
      [x.visit, value, days],
    );
  await status("no_show", 10);
  expect(await x.ask()).toBe(true);
  await status("confirmed");
  await status("no_show");
  const send = vi.fn(async () => ({ id: "pi_fee", status: "succeeded" }));
  // Not at once: this absence has its own day, unless asked for.
  expect(await dispatchPayment(admin, send)).toBe(false);
  expect(await x.ask()).toBe(true);
  expect(await dispatchPayment(admin, send)).toBe(true);
  expect(send).toHaveBeenCalledTimes(1);
});

it("takes no automatic fee for an absence marked by mistake", async () => {
  const x = await cardKept(0, true);
  await db.query(
    "update public.appointments set starts_at=starts_at-interval '10 days',ends_at=ends_at-interval '10 days',status='no_show' where id=$1",
    [x.visit],
  );
  await db.query(
    "update public.appointments set status='completed' where id=$1",
    [x.visit],
  );
  await db.query(
    "update private.client_checkouts set fee_after=now()-interval '1 day' where id=$1 and fee_after is not null",
    [x.checkoutId],
  );
  const send = vi.fn();
  expect(await dispatchPayment(admin, send)).toBe(false);
  expect(send).not.toHaveBeenCalled();
});

it("keeps a completed appointment free and denies foreign owners, clients and invalid delays", async () => {
  const x = await prepare(true, true, 30);
  const other = await createProfessional("other");
  expect(
    (
      await other.client.rpc("client_payment_rule", {
        ...x.args,
        p_rule: { mode: "none" },
      })
    ).error,
  ).toBeTruthy();
  expect((await anonClient().rpc("client_payment_claim")).error).toBeTruthy();
  expect(
    (
      await x.owner.client.rpc("client_payment_rule", {
        ...x.args,
        p_rule: {
          mode: "card_hold",
          unit: "cents",
          value: 500,
          label: "fee",
          delayDays: 31,
        },
      })
    ).error,
  ).toBeTruthy();
  const h = await x.start();
  expect(await consumeConnect(admin, x.event(h.checkoutId))).toBe("confirmed");
  await db.query(
    "update public.appointments set status='completed',completed_at=now() where business_id=$1",
    [x.id],
  );
  expect(await dispatchPayment(admin, vi.fn())).toBe(false);
});

it("a first checkout wins a parallel collision and a config change never authorizes a stale debit", async () => {
  const x = await prepare();
  const results = await Promise.allSettled([
    x.start(),
    beginCheckout(
      admin,
      { ...x.input, booking: { ...x.booking, requestId: randomUUID() } },
      randomIp(),
      x.send,
    ),
  ]);
  expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  const success = results.find((x) => x.status === "fulfilled")!;
  const h = success.value;
  expect(
    (
      await admin.rpc("client_checkout_status", {
        p_id: h.checkoutId,
        p_request_id: randomUUID(),
      })
    ).data,
  ).toBeNull();
  await x.owner.client
    .rpc("client_payment_rule", { ...x.args, p_rule: { mode: "none" } })
    .throwOnError();
  expect(await consumeConnect(admin, x.event(h.checkoutId))).toBe("refund_due");
  expect(await x.appts()).toHaveLength(0);
  await dispatchPayment(admin, async () => ({
    id: "re_2",
    status: "succeeded",
  }));
});

it("charges only a documented late customer cancellation, never a business cancellation", async () => {
  const x = await prepare(true, true, 10);
  const h = await x.start();
  await consumeConnect(admin, x.event(h.checkoutId));
  const {
    rows: [a],
  } = await db.query(
    "update public.appointments set status='cancelled' where business_id=$1 returning id,version,starts_at",
    [x.id],
  );
  const send = vi.fn(async () => ({ id: "pi_late", status: "succeeded" }));
  expect(await dispatchPayment(admin, send)).toBe(false);
  await db.query(
    "insert into private.hub_appointment_changes(business_id,request_id,account_id,appointment_id,kind,fingerprint,from_starts_at,version_after) values ($1,$2,$3,$4,'cancel','local',$5,$6)",
    [x.id, randomUUID(), randomUUID(), a.id, a.starts_at, a.version],
  );
  expect(await dispatchPayment(admin, send)).toBe(true);
  expect(await dispatchPayment(admin, send)).toBe(false);
});

/** A card kept ten days before; the visit is seven days ahead: too late. */
async function cardKept(delayDays = 10, automatic = false) {
  const x = await prepare(true, automatic, delayDays);
  const { checkoutId } = await x.start();
  await consumeConnect(admin, x.event(checkoutId));
  const visit = (await x.appts())[0].id as string;
  const at = { p_business_id: x.id, p_appointment_id: visit };
  return {
    ...x,
    checkoutId,
    visit,
    money: async () =>
      (await x.owner.client.rpc("client_online_money", at).throwOnError())
        .data as Record<string, unknown>[],
    forCustomer: (version = 1) =>
      x.owner.client.rpc("agenda_cancel_for_client", {
        ...at,
        p_expected_version: version,
      }),
    byPro: () =>
      x.owner.client
        .rpc("agenda_set_appointment_status", {
          ...at,
          p_expected_version: 1,
          p_status: "cancelled",
        })
        .throwOnError(),
    ask: async () =>
      (await x.owner.client.rpc("client_request_fee", at).throwOnError()).data,
    fees: async () =>
      (
        (
          await x.owner.client
            .rpc("money_book", { p_business_id: x.id })
            .throwOnError()
        ).data as { fees: Record<string, unknown>[] }
      ).fees,
  };
}

it.each([true, false])(
  "lets the owner ask the fee of a late cancellation told by phone, never by itself, automatic=%s",
  async (automatic) => {
    const x = await cardKept(10, automatic);
    expect(await x.money()).toMatchObject([
      {
        label: "fee",
        state: "card",
        amount: 1200,
        refundCents: null,
        refundIfCustomerCancels: null,
        refundIfAbsent: null,
        feeIfCustomerCancels: 1200,
        feeIfAbsent: 1200,
      },
    ]);
    // Nothing went out: no refund to follow either.
    expect(
      (
        await x.owner.client
          .rpc("client_online_money", { p_business_id: x.id })
          .throwOnError()
      ).data,
    ).toEqual([]);
    expect(await x.ask()).toBe(false);
    await x.forCustomer().throwOnError();
    // Sent twice by a slow phone: the same cancellation.
    await x.forCustomer().throwOnError();
    expect(await x.money()).toEqual([]);
    const send = vi.fn(async () => ({ id: "pi_phone", status: "succeeded" }));
    expect(await dispatchPayment(admin, send)).toBe(false);
    expect(await x.fees()).toMatchObject([
      { appointmentId: x.visit, state: "ask", absent: false, amount: 1200 },
    ]);
    expect(await x.ask()).toBe(true);
    expect(await x.ask()).toBe(false);
    expect(await dispatchPayment(admin, send)).toBe(true);
    expect(send).toHaveBeenCalledExactlyOnceWith(
      x.account,
      "payment_intents",
      x.checkoutId + ":fee",
      expect.objectContaining({ amount: "1200", payment_method: "pm_test" }),
    );
    expect(await x.fees()).toEqual([]);
  },
);

it("asks no fee for a cancellation in time, nor for the professional's own", async () => {
  const early = await cardKept(2, true);
  expect(await early.money()).toMatchObject([
    { feeIfCustomerCancels: 0, feeIfAbsent: 1200 },
  ]);
  await early.forCustomer().throwOnError();
  const mine = await cardKept(10, true);
  await mine.byPro();
  // Another screen, left open, says the customer did: too late to say so.
  expect((await mine.forCustomer()).error?.message).toBe("stale_appointment");
  // A visit changed since: the fee was agreed for another one.
  const changed = await cardKept(10, true);
  await db.query(
    "update public.appointments set price_cents_snapshot=price_cents_snapshot+100 where id=$1",
    [changed.visit],
  );
  expect(await changed.money()).toMatchObject([
    { feeIfCustomerCancels: 0, feeIfAbsent: 0 },
  ]);
  const { rows } = await db.query<{ version: number }>(
    "select version from public.appointments where id=$1",
    [changed.visit],
  );
  await changed.forCustomer(rows[0]!.version).throwOnError();
  for (const x of [early, mine, changed]) {
    expect(await x.ask()).toBe(false);
    expect(await x.fees()).toEqual([]);
  }
  expect(await dispatchPayment(admin, vi.fn())).toBe(false);
});

it("keeps payment RPCs server-only and checks both identifiers over HTTP", async () => {
  const x = await prepare();
  const { checkoutId } = await x.start();
  const { slug, serviceId, requestId } = x.booking;
  for (const client of [anonClient(), x.owner.client]) {
    expect(
      (
        await client.rpc("client_checkout_status", {
          p_id: checkoutId,
          p_request_id: requestId,
        })
      ).error?.code,
    ).toBe("42501");
    expect(
      (
        await client.rpc("client_payment_policy", {
          p_slug: slug,
          p_service_id: serviceId,
        })
      ).error?.code,
    ).toBe("42501");
  }
  const policy = await getPolicy(
    new Request(
      "http://localhost/api/client-payments/policy?" +
        new URLSearchParams({ slug, serviceId }),
    ),
  );
  expect(policy.status).toBe(200);
  expect((await policy.json()).data).toMatchObject({
    mode: "deposit",
    revision: x.input.revision,
    value: 25,
  });
  const poll = (key: string) =>
    getStatus(
      new Request("http://localhost/api/client-payments/status", {
        method: "POST",
        body: JSON.stringify({ checkoutId, requestId: key }),
      }),
    );
  expect((await poll(randomUUID())).status).toBe(404);
  expect((await poll("invalid")).status).toBe(400);
  const pending = await poll(requestId);
  expect(pending.headers.get("cache-control")).toBe("no-store");
  expect((await pending.json()).data).toEqual({
    state: "pending",
    appointmentId: null,
  });
  expect(await consumeConnect(admin, x.event(checkoutId))).toBe("confirmed");
  expect(kick).not.toHaveBeenCalled();
  const appointmentId = (await x.appts())[0].id;
  expect((await (await poll(requestId)).json()).data).toEqual({
    state: "confirmed",
    appointmentId,
  });
  // Her confirmation email leaves at once.
  expect(kick).toHaveBeenCalledExactlyOnceWith({ appointmentId });
});

it("a paid home visit keeps its address, checked before she pays", async () => {
  const p = await prepare();
  const travel = {
    address: "12 rue des Lilas",
    postalCode: "75011",
    city: "Paris",
    accessNotes: "Code 1234",
  };
  const start = (extra: object) =>
    beginCheckout(
      admin,
      {
        ...p.input,
        booking: { ...p.booking, requestId: randomUUID(), ...extra },
      },
      randomIp(),
      p.send,
    );
  await db.query("update public.services set is_mobile = true where id = $1", [
    p.booking.serviceId,
  ]);
  await db.query(
    `insert into public.business_travel_settings (business_id, enabled, travel_fee_cents)
     values ($1, true, 1000)`,
    [p.id],
  );
  await db.query(
    `insert into public.business_travel_zones (business_id, weekday, label, postal_codes)
     select $1, extract(dow from $2::timestamptz at time zone 'UTC')::int, 'Paris', array['75']`,
    [p.id, p.booking.startsAt],
  );

  await expect(start({})).rejects.toMatchObject({
    code: "validation_error",
    fieldErrors: { travel: expect.anything() },
  });
  await expect(
    start({ travel: { ...travel, postalCode: "69001" } }),
  ).rejects.toMatchObject({ fieldErrors: { travel: expect.anything() } });
  expect(p.send).not.toHaveBeenCalled();

  const address = async (checkoutId: string) =>
    (
      await db.query(
        `select a.service_address, a.service_postal_code, a.access_notes, a.travel_fee_cents_snapshot
         from private.client_checkouts c join public.appointments a on a.id = c.appointment_id
         where c.id = $1`,
        [checkoutId],
      )
    ).rows[0];
  const visit = await start({ travel });
  expect(await consumeConnect(admin, p.event(visit.checkoutId))).toBe(
    "confirmed",
  );
  expect(await address(visit.checkoutId)).toEqual({
    service_address: "12 rue des Lilas",
    service_postal_code: "75011",
    access_notes: "Code 1234",
    travel_fee_cents_snapshot: 1000,
  });
});

it("a paid booking attributes the referral link it came from, once", async () => {
  const x = await prepare();
  const { checkoutId } = await x.start();
  const { requestId } = x.booking;
  const referralCode = randomUUID().replaceAll("-", "").slice(0, 22);
  const referrer = await createClientRecord(
    x.id,
    `${randomUUID()}@client.test`,
    "Léa",
  );
  await db.query(
    `insert into private.loyalty_tier_rules (business_id, tiers, window_days, referral_points, version)
     values ($1, '[]', 365, 50, 1)`,
    [x.id],
  );
  await db.query(
    `insert into private.referral_links (business_id, client_id, code, request_id, expires_at)
     values ($1, $2, $3, gen_random_uuid(), now() + interval '1 day')`,
    [x.id, referrer, referralCode],
  );
  const poll = async (code: string) =>
    (
      await getStatus(
        new Request("http://localhost/api/client-payments/status", {
          method: "POST",
          body: JSON.stringify({ checkoutId, requestId, referralCode: code }),
        }),
      )
    ).json();
  const claims = async () =>
    (
      await db.query(
        "select referrer_client_id as by, reward_points as points from private.referrals where business_id = $1",
        [x.id],
      )
    ).rows;
  // Paid for nothing yet, then booked: a wrong code changes nothing.
  expect((await poll(referralCode)).data.state).toBe("pending");
  expect(await claims()).toEqual([]);
  expect(await consumeConnect(admin, x.event(checkoutId))).toBe("confirmed");
  expect((await poll("pas un code")).data.state).toBe("confirmed");
  expect(await claims()).toEqual([]);
  await poll(referralCode);
  await poll(referralCode);
  expect(await claims()).toEqual([{ by: referrer, points: 50 }]);
});

it("frees the slot of a checkout given up, never one whose card went through", async () => {
  const x = await prepare();
  const h = await x.start();
  const ids = { checkoutId: h.checkoutId, requestId: x.booking.requestId };
  const cancel = (status: string) =>
    vi.fn(async () => ({ id: "pi_local", status }));
  await expect(
    releaseCheckout(
      admin,
      { ...ids, requestId: randomUUID() },
      cancel("canceled"),
    ),
  ).rejects.toMatchObject({ code: "not_found" });
  // Paid, or being paid: Stripe refuses to cancel, the slot stays hers.
  const refused = vi.fn().mockRejectedValue(new Error("400"));
  expect(await releaseCheckout(admin, ids, refused)).toBe(false);
  expect(await releaseCheckout(admin, ids, cancel("processing"))).toBe(false);
  expect(await x.slots()).not.toContain("10:0");
  const send = cancel("canceled");
  expect(await releaseCheckout(admin, ids, send)).toBe(true);
  expect(send).toHaveBeenCalledWith(
    x.account,
    "payment_intents/pi_local/cancel",
    h.checkoutId + ":cancel",
    {},
  );
  expect(await x.slots()).toContain("10:0");
  // Once more: nothing left to ask Stripe.
  expect(await releaseCheckout(admin, ids, refused)).toBe(true);
  expect(refused).toHaveBeenCalledTimes(1);
  expect(
    (
      await anonClient().rpc("client_checkout_release", {
        p_id: ids.checkoutId,
        p_request_id: ids.requestId,
      })
    ).error?.code,
  ).toBe("42501");
});

it("asks a refund again only when Stripe has not made it, and tells the customer once", async () => {
  const x = await prepare();
  const h = await x.start();
  await db.query(
    "update private.client_checkouts set expires_at=now() where id=$1",
    [h.checkoutId],
  );
  expect(await consumeConnect(admin, x.event(h.checkoutId))).toBe("refund_due");
  const retry = (client = x.owner.client) =>
    client.rpc("client_refund_retry", {
      p_business_id: x.id,
      p_id: h.checkoutId,
    });
  const mails = async () =>
    (
      await db.query(
        "select recipient_email::text as mail,payload->'refund' as refund,status from public.email_events where business_id=$1",
        [x.id],
      )
    ).rows;
  const rest = () =>
    db.query(
      "update private.client_checkouts set leased_until=null where id=$1",
      [h.checkoutId],
    );
  expect((await retry()).data).toBe(false);
  await dispatchPayment(admin, async () => ({ id: "re_1", status: "failed" }));
  const other = await createProfessional("other");
  expect((await retry(other.client)).error?.code).toBe("42501");
  expect((await retry()).data).toBe(true);
  expect((await retry()).data).toBe(false);
  // Not before the first answer had its time to come.
  const send = vi.fn(async () => ({ id: "re_2", status: "failed" }));
  const none = vi.fn(async () => [
    { id: "re_1", amount: 1625, status: "failed" },
  ]);
  expect(await dispatchPayment(admin, send, none)).toBe(false);
  await rest();
  // A late word about the refund that failed changes nothing.
  const word = (id: string, status: string) =>
    consumeConnect(admin, {
      id: "evt_" + randomUUID(),
      account: x.account,
      livemode: false,
      type: "refund.updated",
      data: {
        object: {
          id,
          object: "refund",
          payment_intent: "pi_local",
          currency: "eur",
          amount: 1625,
          status,
          metadata: { client_payment: h.checkoutId },
        },
      },
    });
  expect(await word("re_1", "succeeded")).toBe("ignored");
  expect(await dispatchPayment(admin, send, none)).toBe(true);
  expect(send).toHaveBeenCalledWith(
    x.account,
    "refunds",
    h.checkoutId + ":refund:1",
    expect.objectContaining({ amount: "1625" }),
  );
  expect(await mails()).toEqual([]);
  // Stripe unreadable: nothing is sent, it can be asked again.
  expect((await retry()).data).toBe(true);
  await rest();
  const untouched = vi.fn();
  await dispatchPayment(
    admin,
    untouched,
    vi.fn().mockRejectedValue(new Error()),
  );
  // Made meanwhile: found, not made twice.
  expect((await retry()).data).toBe(true);
  await rest();
  await dispatchPayment(admin, untouched, async () => [
    { id: "re_3", amount: 1625, status: "succeeded" },
  ]);
  expect(untouched).not.toHaveBeenCalled();
  expect(await word("re_3", "succeeded")).toBe("ignored");
  expect(await mails()).toEqual([
    {
      mail: "lou@test.local",
      status: "pending",
      refund: expect.objectContaining({
        cents: 1625,
        paidCents: 1625,
        firstName: "Lou",
      }),
    },
  ]);
  const sent = vi.fn<
    (m: { subject: string; text: string }) => Promise<unknown>
  >(async () => ({ providerMessageId: "m1" }));
  const deps = {
    admin,
    transport: { name: "test", send: sent } as never,
    from: "Higani <no-reply@test.local>",
    appUrl: "http://localhost",
  };
  expect(await runEmailOutbox(deps, { businessId: x.id })).toMatchObject({
    sent: 1,
  });
  expect(sent.mock.calls[0]![0].subject).toContain("Remboursement de 16,25");
  expect(sent.mock.calls[0]![0].text).toContain("n’a pas pu être pris");
  await db.query(
    "update public.email_events set created_at=now()-interval '25 hours' where business_id=$1",
    [x.id],
  );
  await dispatchPayment(admin, vi.fn());
  expect(await mails()).toEqual([]);
});

it("tells a customer what comes back when a visit is cancelled, and nothing once it is no longer true", async () => {
  const x = await prepare();
  const h = await x.start();
  expect(await consumeConnect(admin, x.event(h.checkoutId))).toBe("confirmed");
  await db.query(
    "update public.appointments set status='cancelled' where business_id=$1",
    [x.id],
  );
  await dispatchPayment(admin, async () => ({
    id: "re_1",
    status: "succeeded",
  }));
  const { data } = await admin
    .rpc("email_outbox_claim", { p_business_id: x.id, p_per_business: 20 })
    .throwOnError();
  const refund = (data as { type: string }[]).find(
    ({ type }) => type === "payment_refunded",
  );
  const email = claimedEmailSchema.parse(refund);
  expect(email).toMatchObject({
    recipient: "lou@test.local",
    refund: { cents: 1625, firstName: "Lou", service: expect.any(String) },
    appointment: { id: expect.any(String) },
  });
  // The money came back to the professional since: this news is no longer true.
  await db.query(
    "update private.client_checkouts set state='refund_due',fee_state='review' where id=$1",
    [h.checkoutId],
  );
  const { data: prepared } = await admin
    .rpc("email_outbox_prepare", {
      p_id: email.id,
      p_claim_id: email.claimId,
      p_appointment_version: email.appointment.version as number,
      p_message: { to: email.recipient, subject: "s", text: "t", html: "h" },
    })
    .throwOnError();
  expect(prepared).toEqual({ action: "cancelled", code: "refund_withdrawn" });
});
