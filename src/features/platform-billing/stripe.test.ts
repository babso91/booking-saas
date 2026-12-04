import { createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import { billingEventSchema } from "@/features/platform-billing/schemas";
import {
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
      eventId: "evt_1",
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
      kind: "renewal_succeeded",
      businessId,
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
