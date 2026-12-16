import { createHmac } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/billing/stripe/route";
import { MemoryTransport } from "@/features/notifications/transport/memory";
import { alertToReconcile } from "@/features/platform-billing/alert";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
let transport: MemoryTransport;
vi.mock("@/lib/env/server", () => ({
  getStripeEnv: () => ({ STRIPE_WEBHOOK_SECRET: "fixture" }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => ({ rpc }),
}));
vi.mock("@/features/notifications/transport", () => ({
  getEmailTransport: () => ({ transport, from: "test@example.invalid" }),
}));
vi.mock("@/features/platform-billing/welcome", () => ({
  sendWelcome: vi.fn(),
}));

const businessId = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";

async function deliver(id = "in_one", delivery = "evt_1") {
  const subscription = "sub_1";
  const created = Math.floor(Date.now() / 1000);
  const object = {
    id,
    billing_reason: "subscription_cycle",
    subscription,
    subscription_details: { metadata: { businessId } },
    lines: {
      data: [
        {
          type: "subscription",
          subscription,
          proration: false,
          period: { start: 1798761600, end: 1801440000 },
        },
      ],
    },
    amount_paid: 2900,
    currency: "eur",
  };
  const raw = JSON.stringify({
    id: delivery,
    created,
    type: "invoice.paid",
    data: { object },
  });
  const signature = createHmac("sha256", "fixture")
    .update(created + "." + raw)
    .digest("hex");
  const response = await POST(
    new Request("http://localhost/api/billing/stripe", {
      method: "POST",
      body: raw,
      headers: { "stripe-signature": "t=" + created + ",v1=" + signature },
    }),
  );
  expect(response.status).toBe(200);
  return (await response.json()).outcome;
}

describe("reconcile alert on a Stripe replay", () => {
  beforeEach(() => {
    vi.stubEnv("PROBLEM_REPORT_TO", "ops@example.invalid");
    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        throw Error("offline");
      }),
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
    transport = new MemoryTransport({ idempotency: true });
    rpc.mockResolvedValue({ data: "staged", error: null });
  });
  afterEach(() => {
    expect(fetch).not.toHaveBeenCalled();
    rpc.mockReset();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it.each(["staged", "rejected"])(
    "one email for %s, including another delivery id",
    async (outcome) => {
      rpc.mockResolvedValue({ data: outcome, error: null });
      expect(await deliver()).toBe(outcome);
      expect(await deliver()).toBe(outcome);
      expect(await deliver("in_one", "evt_2")).toBe(outcome);
      expect(transport.sent).toHaveLength(1);
      expect(transport.sent[0]!.text).toContain("invoice.paid:in_one");
      expect(transport.sent[0]!.text).toContain(businessId);
      expect(transport.sent[0]!.idempotencyKey).toMatch(
        /^billing-reconcile\/[0-9a-f]{64}$/,
      );
    },
  );
  it("coalesces five simultaneous deliveries", async () => {
    await Promise.all(Array.from({ length: 5 }, () => deliver()));
    expect(transport.sent).toHaveLength(1);
  });
  it("keeps distinct invoices for the same business separate", async () => {
    await deliver();
    await deliver("in_two", "evt_2");
    expect(transport.sent).toHaveLength(2);
    expect(transport.sent[0]!.idempotencyKey).not.toBe(
      transport.sent[1]!.idempotencyKey,
    );
  });
  it("can retry a failed send without failing the webhook", async () => {
    transport.failNext("provider_unavailable");
    expect(await deliver()).toBe("staged");
    expect(transport.sent).toHaveLength(0);
    expect(await deliver()).toBe("staged");
    expect(transport.sent).toHaveLength(1);
    expect(transport.attempts[1]).toEqual(transport.attempts[0]);
  });
  it("does not deliver twice if acceptance was lost", async () => {
    transport.acceptThenFailNext();
    expect(await deliver()).toBe("staged");
    expect(await deliver()).toBe("staged");
    expect(transport.sent).toHaveLength(1);
  });
  it("keeps the scheduled subscription reminders independent", async () => {
    await alertToReconcile("Abonnement décalé", [businessId]);
    await alertToReconcile("Abonnement décalé", [businessId]);
    expect(transport.sent).toHaveLength(2);
  });
  it.each(["applied", "ignored_stale"])("no alert for %s", async (outcome) => {
    rpc.mockResolvedValue({ data: outcome, error: null });
    expect(await deliver()).toBe(outcome);
    expect(transport.attempts).toHaveLength(0);
  });
});
