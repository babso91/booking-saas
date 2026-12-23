import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  signedEvent,
  connectTransport,
  consumeConnect,
  dispatchPayment,
} from "./stripe";
import { paymentRuleSchema } from "./contracts";
import { connectAccount, dashboardLink } from "./onboarding";
import type { AppSupabaseClient } from "@/lib/supabase/types";
const now = 1700000000000;
const raw = JSON.stringify({
  id: "evt_1",
  type: "setup_intent.succeeded",
  account: "acct_A",
  livemode: false,
  data: {
    object: {
      object: "setup_intent",
      id: "seti_1",
      metadata: { checkout: "90febd5e-2b46-4413-b92b-b44ec5fb2800" },
    },
  },
});
const digest = createHmac("sha256", "local")
  .update(now / 1000 + "." + raw)
  .digest("hex");
const header = "t=" + now / 1000 + ",v1=old,v1=" + digest;
it("authenticates the exact raw event with one valid rotated signature and scopes it to Connect", async () => {
  const event = signedEvent(raw, header, "local", false, now)!;
  const rpc = vi.fn().mockResolvedValue({ data: "confirmed" });
  await consumeConnect({ rpc } as unknown as AppSupabaseClient, event);
  expect(rpc).toHaveBeenCalledWith(
    "client_checkout_confirm",
    expect.objectContaining({ p_account: "acct_A", p_event: "evt_1" }),
  );
  expect(signedEvent(raw + " ", header, "local", false, now)).toBeNull();
  expect(signedEvent(raw, header, "local", true, now)).toBeNull();
  expect(signedEvent(raw, header, "other", false, now)).toBeNull();
  expect(signedEvent(raw, header, "local", false, now + 301000)).toBeNull();
  expect(signedEvent(raw, "", "local", false, now)).toBeNull();
  expect(
    await consumeConnect({ rpc } as unknown as AppSupabaseClient, {
      ...event,
      type: "payment_intent.succeeded",
    }),
  ).toBe("ignored");
  expect(rpc).toHaveBeenCalledTimes(1);
});
it("direct charges use the connected account and a stable scoped idempotency key", async () => {
  const http = vi
    .fn<typeof fetch>()
    .mockResolvedValue(Response.json({ id: "pi_A" }));
  await connectTransport("fake", http)(
    "acct_A",
    "payment_intents",
    "abc:deposit",
    { application_fee_amount: "0" },
  );
  const [url, init] = http.mock.calls[0]!;
  expect(url).toBe("https://api.stripe.com/v1/payment_intents");
  expect(init?.headers).toMatchObject({
    "Stripe-Account": "acct_A",
    "Idempotency-Key": "higani:connect:abc:deposit",
  });
  expect(String(init?.body)).toBe("application_fee_amount=0");
});
it.each([0, 31, -1, 1.5, 30])("checks delay %s", (delayDays) => {
  expect(
    paymentRuleSchema.safeParse({
      mode: "card_hold",
      label: "fee",
      unit: "percent",
      value: 25,
      automatic: true,
      delayDays,
    }).success,
  ).toBe([0, 30].includes(delayDays));
});

const fee = {
  checkoutId: "90febd5e-2b46-4413-b92b-b44ec5fb2800",
  action: "charge",
  account: "acct_A",
  amount: 1200,
  intent: "seti_1",
  customer: "cus_A",
  method: "pm_A",
};
const refund = {
  ...fee,
  checkoutId: "90febd5e-2b46-4413-b92b-b44ec5fb2801",
  action: "refund",
  intent: "pi_1",
  customer: null,
  method: null,
};

it.each([
  [fee, refund, 402],
  [refund, fee, 400],
] as const)(
  "sends a refusal to review and continues the queue (case %#)",
  async (first, next, status) => {
    const jobs = [first, next];
    const rpc = vi.fn(async (name: string) => ({
      data: name === "client_payment_claim" ? (jobs.shift() ?? null) : true,
    }));
    const admin = { rpc } as unknown as AppSupabaseClient;
    const http = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status }))
      .mockResolvedValueOnce(
        Response.json({ id: "next_ref", status: "succeeded" }),
      );
    const send = connectTransport("fake", http);
    expect(await dispatchPayment(admin, send)).toBe(true);
    expect(rpc).toHaveBeenLastCalledWith("client_payment_settle", {
      p_id: first.checkoutId,
      p_ref: null,
      p_success: false,
    });
    expect(await dispatchPayment(admin, send)).toBe(true);
    expect(rpc).toHaveBeenLastCalledWith("client_payment_settle", {
      p_id: next.checkoutId,
      p_ref: "next_ref",
      p_success: true,
    });
    expect(await dispatchPayment(admin, send)).toBe(false);
    expect(http).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenCalledTimes(5);
  },
);

it("does not hide a failed settlement after a transport timeout", async () => {
  const rpc = vi
    .fn()
    .mockResolvedValueOnce({ data: fee })
    .mockResolvedValueOnce({ data: false });
  const send = vi.fn().mockRejectedValue(new Error("timeout"));
  await expect(
    dispatchPayment({ rpc } as unknown as AppSupabaseClient, send),
  ).rejects.toMatchObject({ code: "internal" });
  expect(rpc).toHaveBeenLastCalledWith("client_payment_settle", {
    p_id: fee.checkoutId,
    p_ref: null,
    p_success: false,
  });
  expect(send).toHaveBeenCalledTimes(1);
});

describe("her Stripe account", () => {
  const business = "90febd5e-2b46-4413-b92b-b44ec5fb2802";
  const admin = (data: unknown) =>
    ({
      rpc: vi.fn(() => ({ throwOnError: async () => ({ data }) })),
    }) as unknown as AppSupabaseClient;
  const account = { account: "acct_A", ready: false };
  const origin = "http://localhost:3000";

  it("sends her back to the payment page, whatever happened there", async () => {
    const http = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          id: "acct_A",
          charges_enabled: false,
          payouts_enabled: false,
          metadata: { higani_business: business },
        }),
      )
      .mockResolvedValueOnce(
        Response.json({ url: "https://connect.stripe.com/setup/x" }),
      );
    expect(
      await connectAccount(admin(account), business, "sk_test_x", origin, http),
    ).toEqual({ ready: false, url: "https://connect.stripe.com/setup/x" });
    const body = new URLSearchParams(String(http.mock.calls[1]![1]!.body));
    expect(body.get("return_url")).toBe(
      origin + "/app/settings/payments?connect=return",
    );
    expect(body.get("refresh_url")).toBe(
      origin + "/app/settings/payments?connect=refresh",
    );
  });

  it("opens only her own space, and only on Stripe's domain", async () => {
    const answer = (url: string) =>
      vi.fn<typeof fetch>().mockResolvedValue(Response.json({ url }));
    const http = answer("https://connect.stripe.com/express/x");
    expect(
      await dashboardLink(admin(account), business, "sk_test_x", origin, http),
    ).toEqual({ url: "https://connect.stripe.com/express/x" });
    expect(http.mock.calls[0]![0]).toBe(
      "https://api.stripe.com/v1/accounts/acct_A/login_links",
    );
    await expect(
      dashboardLink(
        admin(account),
        business,
        "sk_test_x",
        origin,
        answer("https://connect.stripe.com.evil.test/x"),
      ),
    ).rejects.toThrow();
    await expect(
      dashboardLink(admin(null), business, "sk_test_x", origin, http),
    ).rejects.toMatchObject({ code: "not_found" });
    // A live key never leaves an unsecured address.
    await expect(
      dashboardLink(admin(account), business, "sk_live_x", origin, http),
    ).rejects.toMatchObject({ code: "booking_unavailable" });
  });
});
