import { createHmac } from "node:crypto";
import { expect, it, vi } from "vitest";
import { signedEvent, connectTransport, consumeConnect } from "./stripe";
import { paymentRuleSchema } from "./contracts";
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
