import { createHmac } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

import { billingEventSchema } from "@/features/platform-billing/schemas";
import {
  chargeRenewal,
  isDefinitiveRefusal,
  StripeError,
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

  it("an expired checkout fails her change; renewals come from payment intents", () => {
    expect(
      valid(event("checkout.session.expired", { metadata: { commandId } }))
        .kind,
    ).toBe("payment_failed");
    const renewal = {
      metadata: { businessId, renewalOf: "2027-01-01T00:00:00+00:00" },
    };
    expect(
      valid(
        event("payment_intent.succeeded", {
          ...renewal,
          amount_received: 2900,
          currency: "eur",
        }),
      ),
    ).toMatchObject({
      eventId: "payment_intent.succeeded:x",
      kind: "renewal_succeeded",
      businessId,
      renewalOf: "2027-01-01T00:00:00+00:00",
      amountMinor: 2900,
      currency: "EUR",
    });
    expect(
      valid(event("payment_intent.payment_failed", renewal)),
    ).toMatchObject({
      kind: "renewal_failed",
      businessId,
      graceDays: 7,
    });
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
    expect(toBillingEvent(event("customer.created", {}))).toBeNull();
  });
});

describe("chargeRenewal", () => {
  const env = {
    STRIPE_SECRET_KEY: "sk_test_unit0123456789abcdef",
    STRIPE_WEBHOOK_SECRET: "whsec_unit0123456789abcdef",
  };
  const renewal = {
    businessId: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f",
    customerId: "cus_Unit",
    periodEnd: "2027-01-01T00:00:00+00:00",
    amountMinor: 2900,
  };
  const reply = (status: number, body: object) =>
    new Response(JSON.stringify(body), { status });
  /** Stripe answers: her customer with a card, her intents, then the charge. */
  function stripeSays(intents: object[], charge: Response) {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          reply(200, {
            id: "cus_Unit",
            invoice_settings: { default_payment_method: "pm_1" },
          }),
        )
        .mockResolvedValueOnce(reply(200, { data: intents }))
        .mockResolvedValueOnce(charge),
    );
  }
  afterEach(() => vi.unstubAllGlobals());

  it("charges only under the attempt it reserved, never with one in flight", async () => {
    const reserved = vi.fn(async () => "2027-01-01T01:00:00+00:00");
    stripeSays([], reply(200, { id: "pi_1", status: "succeeded" }));
    expect(await chargeRenewal(env, renewal, reserved)).toBe("charged");
    expect(reserved).toHaveBeenCalledOnce();
    const charge = vi.mocked(fetch).mock.calls[2]!;
    expect(
      (charge[1]!.headers as Record<string, string>)["Idempotency-Key"],
    ).toBe(
      `renewal:${renewal.businessId}:${renewal.periodEnd}:2027-01-01T01:00:00+00:00`,
    );

    // Another run holds this period's attempt: no charge.
    stripeSays([], reply(200, { id: "pi_2", status: "succeeded" }));
    expect(await chargeRenewal(env, renewal, async () => null)).toBe(
      "tried_today",
    );
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2);

    const notAgain = vi.fn(async () => "x");
    stripeSays(
      [
        {
          id: "pi_1",
          status: "succeeded",
          created: 1,
          metadata: {
            businessId: renewal.businessId,
            renewalOf: renewal.periodEnd,
          },
        },
      ],
      reply(500, {}),
    );
    expect(await chargeRenewal(env, renewal, notAgain)).toBe("in_flight");
    expect(notAgain).not.toHaveBeenCalled();
  });

  it("a declined card waits for Stripe's event; any other refusal throws, definitive or not", async () => {
    const noted = async () => "2027-01-01T01:00:00+00:00";
    stripeSays([], reply(402, { error: { code: "card_declined" } }));
    expect(await chargeRenewal(env, renewal, noted)).toBe("declined");

    stripeSays([], reply(400, { error: { code: "amount_too_small" } }));
    const refused = await chargeRenewal(env, renewal, noted).catch((e) => e);
    expect(isDefinitiveRefusal(refused)).toBe(true);

    stripeSays([], reply(503, {}));
    const later = await chargeRenewal(env, renewal, noted).catch((e) => e);
    expect(later).toBeInstanceOf(StripeError);
    expect(isDefinitiveRefusal(later)).toBe(false);
  });
});
