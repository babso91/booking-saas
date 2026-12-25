import { createHmac } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

import { billingEventSchema } from "@/features/platform-billing/schemas";
import {
  createCheckout,
  syncSubscription,
  toBillingEvent,
  verifyStripeSignature,
  type StripeEvent,
} from "@/features/platform-billing/stripe";

const secret = "whsec_test_0123456789abcdef";
const sign = (raw: string, t: number, key = secret) =>
  `t=${t},v1=${createHmac("sha256", key).update(`${t}.${raw}`).digest("hex")}`;

describe("verifyStripeSignature", () => {
  const raw = '{"id":"evt_1"}';
  const now = 1_800_000_000;

  it("accepts Stripe's signature, also among several v1", () => {
    expect(verifyStripeSignature(raw, sign(raw, now), secret, now)).toBe(true);
    expect(
      verifyStripeSignature(raw, `${sign(raw, now)},v1=00`, secret, now),
    ).toBe(true);
  });

  it("refuses a changed body, another secret, an old event, no header", () => {
    expect(verifyStripeSignature(`${raw} `, sign(raw, now), secret, now)).toBe(
      false,
    );
    expect(
      verifyStripeSignature(raw, sign(raw, now, "whsec_other"), secret, now),
    ).toBe(false);
    expect(verifyStripeSignature(raw, sign(raw, now - 301), secret, now)).toBe(
      false,
    );
    expect(verifyStripeSignature(raw, null, secret, now)).toBe(false);
    expect(verifyStripeSignature(raw, "t=x,v1=", secret, now)).toBe(false);
  });
});

describe("toBillingEvent", () => {
  const commandId = "7b0e4d3c-1d2a-4f6b-9c8e-2a1b3c4d5e6f";
  const businessId = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
  const event = (
    type: string,
    object: Record<string, unknown>,
  ): StripeEvent => ({
    id: "evt_1",
    type,
    created: 1_800_000_000,
    data: { object: { id: "x", ...object } },
  });
  const valid = (e: StripeEvent) => billingEventSchema.parse(toBillingEvent(e));

  it("a paid checkout is the payment of her change, in its currency", () => {
    expect(
      valid(
        event("checkout.session.completed", {
          payment_status: "paid",
          amount_total: 1000,
          currency: "eur",
          metadata: { commandId, businessId },
        }),
      ),
    ).toEqual({
      eventId: "checkout.session.completed:x",
      sourceVersion: 1_800_000_000,
      kind: "payment_succeeded",
      commandId,
      amountMinor: 1000,
      currency: "EUR",
    });
  });

  it("an expired checkout fails her change; renewals are her subscription's invoices", () => {
    expect(
      valid(event("checkout.session.expired", { metadata: { commandId } }))
        .kind,
    ).toBe("payment_failed");
    const invoice = {
      billing_reason: "subscription_cycle",
      subscription: "sub_1",
      subscription_details: { metadata: { businessId } },
      lines: {
        data: [
          { type: "invoiceitem", period: { start: 1, end: 2 } },
          {
            type: "subscription",
            proration: true,
            subscription: "sub_1",
            period: { start: 3, end: 4 },
          },
          {
            type: "subscription",
            proration: false,
            subscription: "sub_1",
            period: { start: 1_798_761_600, end: 1_801_440_000 },
          },
        ],
      },
    };
    expect(
      valid(
        event("invoice.paid", {
          ...invoice,
          amount_paid: 2900,
          currency: "eur",
          invoice_pdf: "https://pay.stripe.com/invoice/acct_1/test/pdf",
        }),
      ),
    ).toEqual({
      eventId: "invoice.paid:x",
      sourceVersion: 1_800_000_000,
      kind: "renewal_succeeded",
      businessId,
      subscriptionId: "sub_1",
      renewalOf: "2027-01-01T00:00:00.000Z",
      periodEnd: "2027-02-01T00:00:00.000Z",
      amountMinor: 2900,
      currency: "EUR",
      pdfUrl: "https://pay.stripe.com/invoice/acct_1/test/pdf",
    });
    expect(valid(event("invoice.payment_failed", invoice))).toMatchObject({
      kind: "renewal_failed",
      businessId,
      subscriptionId: "sub_1",
      renewalOf: "2027-01-01T00:00:00.000Z",
      graceDays: 8,
    });
    // Two recurring lines: its period is unreadable, nothing is granted.
    const twice = structuredClone(invoice);
    twice.lines.data[1]!.proration = false;
    expect(valid(event("invoice.paid", twice)).renewalOf).toBe("unreadable");
    // Her first invoice is her checkout's, not a renewal.
    expect(
      toBillingEvent(
        event("invoice.paid", {
          ...invoice,
          billing_reason: "subscription_create",
        }),
      ),
    ).toBeNull();
  });

  it("reads a renewal in the account's newer API version (under parent)", () => {
    const item = (proration: boolean, start: number, end: number) => ({
      parent: {
        type: "subscription_item_details",
        subscription_item_details: { proration, subscription: "sub_1" },
      },
      period: { start, end },
    });
    const invoice = {
      billing_reason: "subscription_cycle",
      parent: {
        type: "subscription_details",
        subscription_details: {
          metadata: { businessId },
          subscription: "sub_1",
        },
      },
      lines: {
        data: [
          {
            parent: { type: "invoice_item_details" },
            period: { start: 1, end: 2 },
          },
          item(true, 3, 4),
          item(false, 1_798_761_600, 1_801_440_000),
        ],
      },
      amount_paid: 2900,
      currency: "eur",
    };
    expect(valid(event("invoice.paid", invoice))).toMatchObject({
      kind: "renewal_succeeded",
      businessId,
      subscriptionId: "sub_1",
      renewalOf: "2027-01-01T00:00:00.000Z",
      periodEnd: "2027-02-01T00:00:00.000Z",
    });
    expect(valid(event("invoice.payment_failed", invoice))).toMatchObject({
      kind: "renewal_failed",
      subscriptionId: "sub_1",
      renewalOf: "2027-01-01T00:00:00.000Z",
    });
    const other = structuredClone(invoice);
    other.lines.data[2] = {
      ...item(false, 1_798_761_600, 1_801_440_000),
      parent: {
        type: "subscription_item_details",
        subscription_item_details: { proration: false, subscription: "sub_2" },
      },
    };
    expect(valid(event("invoice.paid", other)).renewalOf).toBe("unreadable");
  });

  it("ignores what is not ours: unpaid checkout, other intents, other types", () => {
    expect(
      toBillingEvent(
        event("checkout.session.completed", {
          payment_status: "unpaid",
          metadata: { commandId },
        }),
      ),
    ).toBeNull();
    expect(
      toBillingEvent(
        event("payment_intent.succeeded", { metadata: { commandId } }),
      ),
    ).toBeNull();
    expect(
      toBillingEvent(
        event("invoice.paid", {
          billing_reason: "subscription_cycle",
          lines: { data: [] },
        }),
      ),
    ).toBeNull();
    expect(toBillingEvent(event("customer.created", {}))).toBeNull();
  });
});

const env = {
  STRIPE_SECRET_KEY: "sk_test_unit0123456789abcdef",
  STRIPE_WEBHOOK_SECRET: "whsec_unit0123456789abcdef",
};
const reply = (status: number, body: object) =>
  new Response(JSON.stringify(body), { status });
/** Stripe answers these, in order; the calls made are read back. */
function stripeSays(...replies: Response[]) {
  const fake = vi.fn();
  for (const r of replies) fake.mockResolvedValueOnce(r);
  vi.stubGlobal("fetch", fake);
  return () =>
    (fake.mock.calls as [string, RequestInit][]).map(([url, init]) => ({
      call: `${init.method} ${url.replace("https://api.stripe.com/v1/", "")}`,
      form: Object.fromEntries(new URLSearchParams(String(init.body ?? ""))),
    }));
}

describe("createCheckout", () => {
  afterEach(() => vi.unstubAllGlobals());
  const target = {
    commandId: "7b0e4d3c-1d2a-4f6b-9c8e-2a1b3c4d5e6f",
    plan: "signature",
    cadence: "yearly",
    amountMinor: 49000,
    currency: "EUR",
    expiresAt: "2027-01-01T01:00:00Z",
    customerId: "cus_Unit",
  };
  const businessId = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";

  it("a payment that starts a period starts her subscription at that price", async () => {
    const calls = stripeSays(
      reply(400, { error: { code: "resource_already_exists" } }),
      reply(200, { id: "cs_1", url: "https://checkout.stripe.com/c/1" }),
    );
    expect(
      await createCheckout(
        env,
        businessId,
        { ...target, restartsPeriod: true },
        "cus_Unit",
        "https://app",
      ),
    ).toBe("https://checkout.stripe.com/c/1");
    const [product, session] = calls();
    expect(product).toMatchObject({
      call: "POST products",
      form: { id: "higani_signature", name: "Higani Signature" },
    });
    expect(session!.call).toBe("POST checkout/sessions");
    expect(session!.form).toMatchObject({
      mode: "subscription",
      "line_items[0][price_data][product]": "higani_signature",
      "line_items[0][price_data][unit_amount]": "49000",
      "line_items[0][price_data][recurring][interval]": "year",
      "subscription_data[metadata][businessId]": businessId,
      "metadata[commandId]": target.commandId,
    });
    expect(session!.form["invoice_creation[enabled]"]).toBeUndefined();
  });

  it("during the free trial, takes the card and charges at its end", async () => {
    const calls = stripeSays(
      reply(200, { id: "higani_signature" }),
      reply(200, { id: "cs_3", url: "https://checkout.stripe.com/c/3" }),
    );
    await createCheckout(
      env,
      businessId,
      {
        ...target,
        restartsPeriod: true,
        trialEnd: "2027-01-10T00:00:00.9Z",
      },
      "cus_Unit",
      "https://app",
    );
    expect(calls()[1]!.form["subscription_data[trial_end]"]).toBe(
      String(Date.parse("2027-01-10T00:00:00Z") / 1000),
    );
    const given = (payment_status: string) =>
      toBillingEvent({
        id: "evt_1",
        type: "checkout.session.completed",
        created: 1,
        data: {
          object: {
            id: "cs_3",
            payment_status,
            amount_total: 0,
            currency: "eur",
            metadata: { commandId: target.commandId },
          },
        },
      });
    expect(given("no_payment_required")).toMatchObject({
      kind: "payment_succeeded",
      amountMinor: 0,
    });
    expect(given("unpaid")).toBeNull();
  });

  it("a prorated upgrade is paid once, with its invoice", async () => {
    const calls = stripeSays(
      reply(200, { id: "higani_signature" }),
      reply(200, { id: "cs_2", url: "https://checkout.stripe.com/c/2" }),
    );
    await createCheckout(
      env,
      businessId,
      {
        ...target,
        cadence: "monthly",
        amountMinor: 1000,
        restartsPeriod: false,
      },
      "cus_Unit",
      "https://app",
    );
    const form = calls()[1]!.form;
    expect(form).toMatchObject({
      mode: "payment",
      "invoice_creation[enabled]": "true",
    });
    expect(
      form["line_items[0][price_data][recurring][interval]"],
    ).toBeUndefined();
  });
});

describe("syncSubscription", () => {
  afterEach(() => vi.unstubAllGlobals());
  const target = {
    businessId: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f",
    subscriptionId: "sub_Unit",
    ended: false,
    plan: "core",
    cadence: "monthly",
    amountMinor: 2900,
    cancelAtPeriodEnd: false,
    revision: 1,
    periodEnd: "2027-02-01T00:00:00.000Z",
    replaced: [] as string[],
  };
  const subscription = (price: object, extra: object = {}) =>
    reply(200, {
      id: "sub_Unit",
      status: "active",
      cancel_at_period_end: false,
      current_period_end: Date.parse("2027-02-01T00:00:00Z") / 1000,
      items: { data: [{ id: "si_1", price }] },
      ...extra,
    });
  const core = {
    unit_amount: 2900,
    product: "higani_core",
    recurring: { interval: "month" },
  };
  const forget = vi.fn(async () => {});

  it("leaves a subscription in step alone", async () => {
    const calls = stripeSays(subscription(core));
    expect(await syncSubscription(env, target, forget)).toBe("in_step");
    expect(calls()).toHaveLength(1);
  });

  it("moves her next renewal to her plan, without proration, and follows her cancellation", async () => {
    const calls = stripeSays(
      subscription({ ...core, unit_amount: 4900, product: "higani_signature" }),
      reply(200, { id: "higani_core" }),
      reply(200, { id: "sub_Unit" }),
    );
    expect(
      await syncSubscription(
        env,
        { ...target, cancelAtPeriodEnd: true },
        forget,
      ),
    ).toBe("updated");
    const update = calls()[2]!;
    expect(update.call).toBe("POST subscriptions/sub_Unit");
    expect(update.form).toEqual({
      cancel_at_period_end: "true",
      proration_behavior: "none",
      "items[0][id]": "si_1",
      "items[0][price_data][currency]": "eur",
      "items[0][price_data][product]": "higani_core",
      "items[0][price_data][unit_amount]": "2900",
      "items[0][price_data][recurring][interval]": "month",
    });

    // Only the cancellation moved: the price stays.
    const again = stripeSays(subscription(core), reply(200, {}));
    await syncSubscription(env, { ...target, cancelAtPeriodEnd: true }, forget);
    expect(again()[1]!.form).toEqual({ cancel_at_period_end: "true" });
  });

  it("cancels the subscription of an ended plan, then forgets it; never revives a cancelled one", async () => {
    const calls = stripeSays(subscription(core), reply(200, {}));
    expect(
      await syncSubscription(env, { ...target, ended: true }, forget),
    ).toBe("cancelled");
    expect(calls()[1]!.call).toBe("DELETE subscriptions/sub_Unit");
    expect(forget).toHaveBeenCalledExactlyOnceWith("sub_Unit");

    const cancelled = stripeSays(subscription(core, { status: "canceled" }));
    expect(await syncSubscription(env, target, forget)).toBe("to_reconcile");
    expect(cancelled()).toHaveLength(1);
  });

  it("never writes to a subscription ahead of her paid period: to reconcile", async () => {
    const calls = stripeSays(
      subscription(
        { ...core, unit_amount: 4900 },
        { current_period_end: Date.parse("2027-03-01T00:00:00Z") / 1000 },
      ),
    );
    expect(await syncSubscription(env, target, forget)).toBe("to_reconcile");
    expect(calls()).toHaveLength(1);

    // Even once her plan ended: kept, never cancelled, never forgotten.
    const kept = vi.fn(async () => {});
    const ended = stripeSays(
      subscription(core, {
        current_period_end: Date.parse("2027-03-01T00:00:00Z") / 1000,
      }),
    );
    expect(await syncSubscription(env, { ...target, ended: true }, kept)).toBe(
      "to_reconcile",
    );
    expect(ended()).toHaveLength(1);
    expect(kept).not.toHaveBeenCalled();

    // Unpaid, Stripe's period moves on as well: synced as usual.
    const unpaid = stripeSays(
      subscription(core, {
        status: "past_due",
        current_period_end: Date.parse("2027-03-01T00:00:00Z") / 1000,
      }),
    );
    expect(await syncSubscription(env, target, forget)).toBe("in_step");
    expect(unpaid()).toHaveLength(1);
  });

  it("cancels only the subscriptions a new one replaced, already cancelled or gone included", async () => {
    const forgot = vi.fn(async () => {});
    const calls = stripeSays(
      reply(200, { id: "sub_A", status: "active" }),
      reply(200, {}),
      reply(404, { error: { code: "resource_missing" } }),
      subscription(core),
    );
    expect(
      await syncSubscription(
        env,
        { ...target, replaced: ["sub_A", "sub_Gone"] },
        forgot,
      ),
    ).toBe("in_step");
    expect(calls().map((c) => c.call)).toEqual([
      "GET subscriptions/sub_A",
      "DELETE subscriptions/sub_A",
      "GET subscriptions/sub_Gone",
      "GET subscriptions/sub_Unit",
    ]);
    expect(forgot.mock.calls).toEqual([["sub_A"], ["sub_Gone"]]);
  });
});
