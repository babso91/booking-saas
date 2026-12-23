import { GET as getPolicy } from "@/app/api/client-payments/policy/route";
import { POST as getStatus } from "@/app/api/client-payments/status/route";
import { randomUUID } from "node:crypto";
import { it, expect, vi } from "vitest";
import { createPublicBooking } from "@/features/appointments/data/public-booking";
import {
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
  everyDay,
  randomIp,
  setWeeklyHours,
} from "./support/fixtures";

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => admin,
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
    expect.objectContaining({ amount: "1625", payment_intent: "pi_local" }),
  );
  expect(await x.appts()).toHaveLength(0);
  expect(await consumeConnect(admin, x.event(h.checkoutId))).toBe("refunded");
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
    if (!automatic) {
      expect(await dispatchPayment(admin, send)).toBe(false);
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
        application_fee_amount: "0",
      }),
    );
  },
);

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
  expect((await (await poll(requestId)).json()).data).toEqual({
    state: "confirmed",
    appointmentId: (await x.appts())[0].id,
  });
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
