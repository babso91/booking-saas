import { randomUUID } from "node:crypto";

import { expect, it, vi } from "vitest";

import {
  beginCheckout,
  consumeConnect,
} from "@/features/client-payments/stripe";

import {
  bookingClient,
  createBusiness,
  createProfessional,
  createService,
  dateInDays,
  db,
  everyDay,
  randomIp,
  setWeeklyHours,
} from "../integration/support/fixtures";
import { migrateUp, resetTo } from "./support";

const PRICE = 6500;

it("keeps the payments already made, their rules and the money book, and returns nothing by itself", async () => {
  // The last schema before the whole price online and the refunds.
  resetTo("20270103100000");
  const admin = bookingClient();
  const owner = await createProfessional("payments-upgrade");
  const { id, slug } = await createBusiness(owner.userId, { timezone: "UTC" });
  await setWeeklyHours(id, everyDay(["08:00", "18:00"]));
  const account = "acct_" + randomUUID().replaceAll("-", "");
  await db.query("insert into private.connect_accounts values ($1,$2,true)", [
    id,
    account,
  ]);

  const service = async (rule: object) => {
    const serviceId = await createService(id, { priceCents: PRICE });
    const { data } = await owner.client
      .rpc("client_payment_rule", {
        p_business_id: id,
        p_service_id: serviceId,
        p_rule: rule as never,
      })
      .throwOnError();
    return { serviceId, revision: (data as { revision: string }).revision };
  };
  const deposit = await service({
    mode: "deposit",
    label: "arrhes",
    unit: "percent",
    value: 25,
  });
  const card = await service({
    mode: "card_hold",
    label: "fee",
    unit: "cents",
    value: 1200,
    automatic: true,
  });

  /** A payment opened now; what Stripe says once it is made. */
  const opened = async (
    { serviceId, revision }: typeof deposit,
    cents: number,
    time: string,
  ) => {
    const email = `lou-${randomUUID().slice(0, 8)}@client.test`;
    const ref = randomUUID().replaceAll("-", "");
    const setup = serviceId === card.serviceId;
    const held = await beginCheckout(
      admin,
      {
        booking: {
          requestId: randomUUID(),
          serviceId,
          slug,
          firstName: "Lou",
          email,
          startsAt: `${dateInDays(7)}T${time}:00Z`,
          optionChoiceIds: [],
        },
        revision,
        accepted: true,
        acceptedCents: cents,
      },
      randomIp(),
      vi.fn(async (_account: string, path: string) => ({
        id: (path === "customers" ? "cus_" : setup ? "seti_" : "pi_") + ref,
        client_secret: "fake",
      })),
    );
    const paid = {
      id: "evt_" + ref,
      account,
      livemode: true,
      type: setup ? "setup_intent.succeeded" : "payment_intent.succeeded",
      data: {
        object: {
          id: (setup ? "seti_" : "pi_") + ref,
          object: setup ? "setup_intent" : "payment_intent",
          metadata: { checkout: held.checkoutId },
          status: "succeeded",
          customer: "cus_" + ref,
          payment_method: "pm_" + ref,
          usage: "off_session",
          amount: cents,
          amount_received: cents,
          currency: "eur",
        },
      },
    } as never;
    return { checkoutId: held.checkoutId, paid };
  };
  /** A visit booked with its payment settled. */
  const booked = async (...payment: Parameters<typeof opened>) => {
    const { checkoutId, paid } = await opened(...payment);
    expect(await consumeConnect(admin, paid)).toBe("confirmed");
    const { rows } = await db.query<{ appointment_id: string }>(
      "select appointment_id from private.client_checkouts where id=$1",
      [checkoutId],
    );
    return { visit: rows[0]!.appointment_id };
  };
  const status = async (visit: string, value: "cancelled" | "no_show") => {
    const { rows } = await db.query<{ version: number }>(
      "select version from public.appointments where id=$1",
      [visit],
    );
    await owner.client
      .rpc("agenda_set_appointment_status", {
        p_business_id: id,
        p_appointment_id: visit,
        p_expected_version: rows[0]!.version,
        p_status: value,
      })
      .throwOnError();
  };

  const kept = await booked(deposit, 1625, "10:00");
  const toCancel = await booked(deposit, 1625, "12:00");
  const cancelledBefore = await booked(deposit, 1625, "14:00");
  const cardKept = await booked(card, 1200, "16:00");
  await status(cancelledBefore.visit, "cancelled");
  const across = await opened(deposit, 1625, "08:00");

  const added =
    "array['refund_amount','refund_after','refunded_at','fee_after','refund_method','refund_tries','failed_refunds','balance_online','keep_on_time','keep_late']";
  const rowsOf = async (table: string) =>
    (
      await db.query(
        `select to_jsonb(t)-${added} as row from private.${table} t
          where business_id=$1 order by to_jsonb(t)->>'id',service_id`,
        [id],
      )
    ).rows;
  const book = async () =>
    (await owner.client.rpc("money_book", { p_business_id: id }).throwOnError())
      .data;
  const before = {
    checkouts: await rowsOf("client_checkouts"),
    rules: await rowsOf("client_payment_rules"),
    book: await book(),
  };
  expect(before.checkouts).toHaveLength(5);

  migrateUp();

  expect(await rowsOf("client_checkouts")).toEqual(before.checkouts);
  expect(await rowsOf("client_payment_rules")).toEqual(before.rules);
  // No refund was ever tried for them.
  const { rows: tried } = await db.query(
    `select 1 from private.client_checkouts where business_id = $1
      and (refund_tries <> 0 or failed_refunds <> '{}')`,
    [id],
  );
  expect(tried).toHaveLength(0);
  // Same amounts: an answer may only have gained fields.
  expect(await book()).toMatchObject(before.book as object);

  // Nothing leaves by itself, not even for a visit cancelled before.
  const { data: work } = await admin
    .rpc("client_payment_claim" as never)
    .throwOnError();
  expect(work ?? null).toBeNull();

  const money = async (visit: string) =>
    (
      await owner.client
        .rpc("client_online_money", {
          p_business_id: id,
          p_appointment_id: visit,
        })
        .throwOnError()
    ).data as Record<string, unknown>[];
  // Agreed before a percentage could be chosen: the customer gets nothing back.
  expect(await money(kept.visit)).toMatchObject([
    {
      label: "arrhes",
      amount: 1625,
      state: "held",
      refundIfCustomerCancels: 0,
      refundIfAbsent: 0,
    },
  ]);
  expect(await money(cardKept.visit)).toMatchObject([
    { label: "fee", amount: 1200, state: "card", feeIfAbsent: 1200 },
  ]);

  // Opened before the upgrade, paid after: booked, not returned.
  expect(await consumeConnect(admin, across.paid)).toBe("confirmed");

  // From now on, the professional's cancellation returns all of it.
  await status(toCancel.visit, "cancelled");
  expect(await money(toCancel.visit)).toMatchObject([
    { state: "refunding", refundCents: 1625 },
  ]);
  expect(await money(cancelledBefore.visit)).toMatchObject([{ state: "held" }]);
});
