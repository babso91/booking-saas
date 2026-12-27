import { randomUUID } from "node:crypto";

import { beforeEach, expect, it } from "vitest";

import {
  anonClient,
  bookingClient,
  bookingRequest,
  createBusiness,
  createClientRecord,
  createProfessional,
  createService,
  dateInDays,
  db,
  everyDay,
  randomIp,
  setWeeklyHours,
  updateSettings,
  type Professional,
  type TestBusiness,
} from "./support/fixtures";

// The free trial (docs/FREE_TRIAL_CONTRACT.md): fourteen days, then the page
// takes no new booking until it is paid; also after a cancellation or an
// unpaid renewal. Everything else goes on.

type Rpc = { data: unknown; error: { message: string } | null };
const call = (client: unknown, fn: string, args: object) =>
  (client as { rpc: (f: string, a: object) => Promise<Rpc> }).rpc(fn, args);
async function ok<T>(promise: Promise<Rpc>): Promise<T> {
  const { data, error } = await promise;
  if (error) throw new Error(error.message);
  return data as T;
}
type Summary = {
  state: string;
  revision: number;
  bookingStopsAt: string | null;
  trialFeedbackDue: boolean;
  trial: { state: string; endsAt: string; chargesImmediately: boolean } | null;
};

let owner: Professional;
let business: TestBusiness;
let service: string;
let hour: number;

const summary = () =>
  ok<Summary>(
    call(owner.client, "platform_billing_summary", {
      p_business_id: business.id,
    }),
  );
const paused = () =>
  ok<boolean>(
    call(anonClient(), "get_public_booking_paused", { p_slug: business.slug }),
  );
const slot = () =>
  `${dateInDays(3)}T${String(hour++).padStart(2, "0")}:00:00.000Z`;
/** Books from the page: null, or why it was refused. */
const book = async () => {
  const { requestId } = bookingRequest({});
  const { error } = await call(bookingClient(), "create_public_booking", {
    p_slug: business.slug,
    p_service_id: service,
    p_starts_at: slot(),
    p_first_name: "Alix",
    p_email: `essai-${randomUUID().slice(0, 8)}@client.test`,
    p_request_id: requestId,
    p_client_ip: randomIp(),
  });
  return error?.message ?? null;
};
const endsIn = (interval: string) =>
  db.query(
    "update private.platform_trials set ends_at = now() + $2::interval where business_id = $1",
    [business.id, interval],
  );
const subscription = (set: string) =>
  db.query(
    `update private.platform_subscriptions set ${set} where business_id = $1`,
    [business.id],
  );
const runDue = () => ok(call(bookingClient(), "platform_run_due", {}));

/** The change to Core monthly, quoted and confirmed. */
async function choose(plan = "core") {
  const { revision } = await summary();
  const quote = await ok<{
    quoteId: string;
    dueNowMinor: number;
    nextCharge: { at: string; amountMinor: number };
  }>(
    call(owner.client, "platform_quote_change", {
      p_business_id: business.id,
      p_target_plan: plan,
      p_target_cadence: "monthly",
      p_expected_revision: revision,
      p_promo_code: null,
    }),
  );
  const { commandId } = await ok<{ commandId: string }>(
    call(owner.client, "platform_confirm_change", {
      p_business_id: business.id,
      p_quote_id: quote.quoteId,
      p_expected_revision: revision,
      p_operation_id: randomUUID(),
    }),
  );
  const target = await ok<{ amountMinor: number; trialEnd: string | null }>(
    call(owner.client, "platform_checkout_target", {
      p_business_id: business.id,
      p_command_id: commandId,
    }),
  );
  return { quote, commandId, target };
}
const ingest = (event: object) =>
  ok<string>(
    call(bookingClient(), "platform_ingest_event", {
      p_event: {
        eventId: `trial:${randomUUID()}`,
        sourceVersion: Math.floor(Date.now() / 1000),
        currency: "EUR",
        ...event,
      },
    }),
  );
const cardGiven = (commandId: string, amountMinor: number, end: string) =>
  ingest({
    kind: "payment_succeeded",
    commandId,
    amountMinor,
    subscriptionId: `sub_${randomUUID().replaceAll("-", "")}`,
    periodStart: new Date().toISOString(),
    periodEnd: new Date(end).toISOString(),
  });

beforeEach(async () => {
  hour = 8;
  owner = await createProfessional("trial");
  business = await createBusiness(owner.userId, { timezone: "UTC" });
  await updateSettings(business.id, {
    slot_interval_minutes: 30,
    buffer_minutes: 0,
    minimum_booking_notice_minutes: 0,
    maximum_booking_advance_days: 60,
  } as never);
  await setWeeklyHours(business.id, everyDay(["08:00", "20:00"]));
  service = await createService(business.id);
});

it("starts with the page, lasts fourteen days, then stops new bookings only", async () => {
  expect((await summary()).trial).toMatchObject({ state: "not_started" });
  expect(await book()).toBeNull();
  const { trial } = await summary();
  expect(trial).toMatchObject({ state: "running", chargesImmediately: false });
  expect(Date.parse(trial!.endsAt) - Date.now()).toBeGreaterThan(
    13.9 * 86_400_000,
  );
  expect(await paused()).toBe(false);

  await endsIn("-1 second");
  expect(await paused()).toBe(true);
  expect(await book()).toBe("booking_paused");
  expect((await summary()).trial).toMatchObject({
    state: "ended",
    chargesImmediately: true,
  });
  // The owner's own agenda goes on.
  const { rows } = await db.query(
    "insert into public.appointments (business_id, client_id, service_id, starts_at, ends_at, status, service_name_snapshot, duration_minutes_snapshot, price_cents_snapshot, currency, created_by) select business_id, client_id, service_id, starts_at + interval '5 days', ends_at + interval '5 days', status, service_name_snapshot, duration_minutes_snapshot, price_cents_snapshot, currency, $2 from public.appointments where business_id = $1 limit 1 returning id",
    [business.id, owner.userId],
  );
  expect(rows).toHaveLength(1);
  // Another business of the same owner starts no second trial.
  const second = await createBusiness(owner.userId);
  await db.query("select private.start_trial($1)", [second.id]);
  expect(
    await ok(
      call(anonClient(), "get_public_booking_paused", { p_slug: second.slug }),
    ),
  ).toBe(true);
});

it("starts nowhere until subscriptions open, then gives fourteen days from that day, once", async () => {
  const quiet = await createProfessional("trial-quiet");
  const unopened = await createBusiness(quiet.userId);
  const clientId = await createClientRecord(
    business.id,
    `essai-${randomUUID().slice(0, 8)}@client.test`,
    "Alix",
  );
  const client = await db.connect();
  const end = async (id: string) =>
    (
      await client.query<{ days: number }>(
        "select extract(epoch from ends_at - now())::int / 86400 as days from private.platform_trials where business_id = $1",
        [id],
      )
    ).rows;
  try {
    await client.query("begin");
    await client.query("delete from private.platform_trials_opening");
    // Booked from the page while closed: taken, and no trial runs.
    await client.query(
      `insert into public.appointments (business_id, client_id, service_id, starts_at, ends_at, status, service_name_snapshot, duration_minutes_snapshot, price_cents_snapshot, currency)
       values ($1, $2, $3, now() + interval '2 days', now() + interval '49 hours', 'confirmed', 'Soin', 60, 5000, 'EUR')`,
      [business.id, clientId, service],
    );
    expect(await end(business.id)).toEqual([]);
    await client.query("select private.open_trials()");
    expect(await end(business.id)).toEqual([{ days: 14 }]);
    // Never opened its page: its trial has not started.
    expect(await end(unopened.id)).toEqual([]);
    const { rows } = await client.query("select private.open_trials() as n");
    expect(rows).toEqual([{ n: 0 }]);
  } finally {
    await client.query("rollback");
    client.release();
  }
});

it("stops requests, the waiting list and online payments too", async () => {
  await book();
  await endsIn("-1 second");
  for (const table of [
    "public.booking_requests",
    "private.waitlist_requests",
    "private.client_checkouts",
  ]) {
    await expect(
      db.query(`insert into ${table} (business_id) values ($1)`, [business.id]),
    ).rejects.toThrow("booking_paused");
  }
});

it("takes a card during the trial, charges it at the end, and lets the plan change before", async () => {
  await book();
  const { quote, commandId, target } = await choose();
  const { endsAt } = (await summary()).trial!;
  expect(quote.dueNowMinor).toBe(0);
  expect(Date.parse(quote.nextCharge.at)).toBe(Date.parse(endsAt));
  expect(target.amountMinor).toBe(quote.nextCharge.amountMinor);
  expect(Date.parse(target.trialEnd!)).toBe(Date.parse(endsAt));

  const stripeEnd = new Date(
    Math.floor(Date.parse(endsAt) / 1000) * 1000,
  ).toISOString();
  expect(await cardGiven(commandId, 0, stripeEnd)).toBe("applied");
  expect(await summary()).toMatchObject({
    state: "trialing",
    bookingStopsAt: null,
    trial: { state: "secured" },
  });
  // Nothing was paid: no SMS is offered yet.
  expect(
    await ok(call(owner.client, "sms_usage", { p_business_id: business.id })),
  ).toMatchObject({ remaining: 0, enabled: false });
  const invoices = async () =>
    (
      await db.query(
        "select amount_minor from private.platform_invoices where business_id = $1",
        [business.id],
      )
    ).rows;
  expect(await invoices()).toEqual([]);

  // Another plan before the first charge: still nothing due.
  const other = await choose("signature");
  expect(other.quote.dueNowMinor).toBe(0);
  expect(await cardGiven(other.commandId, 0, stripeEnd)).toBe("applied");

  // The end of the trial: the first charge is the first renewal.
  const { rows } = await db.query<{ sub: string }>(
    "select stripe_subscription_id sub from private.platform_subscriptions where business_id = $1",
    [business.id],
  );
  expect(
    await ingest({
      kind: "renewal_succeeded",
      businessId: business.id,
      subscriptionId: rows[0]!.sub,
      renewalOf: stripeEnd,
      amountMinor: other.target.amountMinor,
    }),
  ).toBe("applied");
  await endsIn("-1 second");
  expect(await summary()).toMatchObject({
    state: "active",
    bookingStopsAt: null,
    trial: null,
  });
  expect(await invoices()).toHaveLength(1);
  expect(await book()).toBeNull();
});

it("reopens on a verified payment only, never on nothing paid", async () => {
  await book();
  await endsIn("-1 second");
  const { quote, commandId, target } = await choose();
  expect(target.trialEnd).toBeNull();
  expect(quote.dueNowMinor).toBe(target.amountMinor);
  const end = new Date(Date.now() + 30 * 86_400_000).toISOString();
  expect(await cardGiven(commandId, 0, end)).toBe("staged");
  expect(await paused()).toBe(true);
  expect(await cardGiven(commandId, target.amountMinor, end)).toBe("applied");
  expect(await paused()).toBe(false);
  expect(await book()).toBeNull();
});

it("stops a week after a cancelled period, and at the end of the grace of an unpaid one", async () => {
  await book();
  const { commandId, target } = await choose();
  await cardGiven(commandId, 0, target.trialEnd!);
  await db.query(
    "update private.platform_trials set settled_at = now() where business_id = $1",
    [business.id],
  );

  await subscription(
    "state = 'active', cancel_requested_at = now(), cancel_at = now() - interval '6 days'",
  );
  await runDue();
  expect((await summary()).state).toBe("ended");
  expect(await book()).toBeNull();
  await subscription("stop_at = stop_at - interval '2 days'");
  expect(await book()).toBe("booking_paused");

  await subscription(
    "source = 'billing', state = 'past_due', cancel_at = null, stop_at = null, grace_until = now() + interval '1 hour'",
  );
  expect(await book()).toBeNull();
  await subscription("grace_until = now() - interval '2 hours'");
  expect(await book()).toBe("booking_paused");
  await runDue();
  expect(await book()).toBe("booking_paused");
});

it("starts no trial for a business that paid before opening its page", async () => {
  const { commandId, target } = await choose();
  expect(target.trialEnd).toBeNull();
  const end = new Date(Date.now() + 30 * 86_400_000).toISOString();
  expect(await cardGiven(commandId, target.amountMinor, end)).toBe("applied");
  expect((await summary()).trial).toBeNull();

  // The page opens, then she cancels: a week after the period she paid.
  expect(await book()).toBeNull();
  await subscription(
    "cancel_requested_at = now(), cancel_at = current_period_end",
  );
  const { trial, bookingStopsAt } = await summary();
  expect(trial).toBeNull();
  expect(Date.parse(bookingStopsAt!)).toBe(Date.parse(end) + 7 * 86_400_000);
  const { rows } = await db.query(
    "select private.trial_deferral($1) as defer_until",
    [business.id],
  );
  expect(rows[0].defer_until).toBeNull();
});

it("never stops a business older than the rule", async () => {
  await db.query(
    "insert into private.platform_trials (business_id, settled_at) values ($1, now())",
    [business.id],
  );
  expect(await book()).toBeNull();
  expect(await summary()).toMatchObject({ trial: null, bookingStopsAt: null });
});

it("emails three days before the end and once stopped, each once, never with a card given", async () => {
  await book();
  // Only this one: the claim is a batch over every business.
  const claim = async () =>
    (
      await ok<{ business_id: string; kind: string; email: string }[]>(
        call(bookingClient(), "platform_claim_trial_emails", {}),
      )
    ).filter((row) => row.business_id === business.id);
  const settle = (kind: string) =>
    ok(
      call(bookingClient(), "platform_settle_trial_email", {
        p_business_id: business.id,
        p_kind: kind,
      }),
    );
  await db.query(
    "update private.platform_trials set settled_at = now() where business_id <> $1 and settled_at is null",
    [business.id],
  );
  expect(await claim()).toEqual([]);
  await endsIn("2 days");
  expect(await claim()).toMatchObject([{ kind: "soon", email: owner.email }]);
  expect(await claim()).toEqual([]);
  await settle("soon");
  expect(await claim()).toEqual([]);
  await endsIn("-1 minute");
  expect(await claim()).toMatchObject([{ kind: "ended" }]);
  await settle("ended");
  expect(await claim()).toEqual([]);

  await db.query(
    "update private.platform_trials set reminded_at = null, ends_at = now() + interval '60 hours' where business_id = $1",
    [business.id],
  );
  const { commandId, target } = await choose();
  await cardGiven(commandId, 0, target.trialEnd!);
  expect(await claim()).toEqual([]);
  expect(
    (await call(owner.client, "platform_claim_trial_emails", {})).error,
  ).not.toBeNull();
});

it("asks what the pro thought once the trial is over, once, and keeps the reason for leaving", async () => {
  const say = async (
    client: unknown,
    kind: string,
    answer: string | null,
    note: string | null = null,
  ) =>
    (
      await call(client, "platform_give_feedback", {
        p_business_id: business.id,
        p_kind: kind,
        p_answer: answer,
        p_liked: null,
        p_disliked: "  ",
        p_note: note,
      })
    ).error?.message ?? null;
  await book();
  expect((await summary()).trialFeedbackDue).toBe(false);
  await endsIn("-1 second");
  expect((await summary()).trialFeedbackDue).toBe(true);

  const stranger = await createProfessional("trial-stranger");
  expect(await say(stranger.client, "trial", "loved")).toBe("forbidden");
  expect(await say(anonClient(), "trial", "loved")).not.toBeNull();
  expect(await say(owner.client, "trial", "price")).toContain("check");
  expect((await summary()).trialFeedbackDue).toBe(true);

  // « Not now » is not asked again; an answer given later still counts.
  expect(await say(owner.client, "trial", null)).toBeNull();
  expect((await summary()).trialFeedbackDue).toBe(false);
  expect(await say(owner.client, "trial", "mixed")).toBeNull();
  expect(
    await say(owner.client, "leaving", "missing", " Un vrai planning "),
  ).toBeNull();
  const { rows } = await db.query(
    "select kind, answer, disliked, note from private.platform_feedback where business_id = $1 order by kind",
    [business.id],
  );
  expect(rows).toEqual([
    {
      kind: "leaving",
      answer: "missing",
      disliked: null,
      note: "Un vrai planning",
    },
    { kind: "trial", answer: "mixed", disliked: null, note: null },
  ]);
});
