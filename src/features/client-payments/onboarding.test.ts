import { describe, expect, it, vi } from "vitest";
import type { AppSupabaseClient } from "@/lib/supabase/types";
import { connectInputSchema } from "./contracts";
import { connectAccount } from "./onboarding";
import { dispatchPayout } from "./payouts";
import { platform } from "./stripe-api";

const business = "90febd5e-2b46-4413-b92b-b44ec5fb2802";
const origin = "http://localhost:3000";
const details = (status: string, entries: object[] = []) => ({
  id: "acct_A",
  metadata: { higani_business: business },
  configuration: {
    merchant: {
      capabilities: {
        card_payments: { status },
        stripe_balance: { payouts: { status } },
      },
    },
  },
  requirements: { entries },
});
/** Answers by address, and keeps what was asked. */
function stripeDouble(answers: Record<string, unknown>) {
  const asked: { path: string; headers: Headers; body: string }[] = [];
  const http = vi.fn<typeof fetch>(async (url, init) => {
    const path = String(url).replace("https://api.stripe.com/", "");
    asked.push({
      path: path.split("?")[0]!,
      headers: new Headers(init?.headers),
      body: String(init?.body ?? ""),
    });
    const answer =
      answers[`${init?.method} ${path.split("?")[0]}`] ??
      (init?.method === "POST" ? {} : undefined);
    return answer ? Response.json(answer) : new Response(null, { status: 404 });
  });
  return { http, asked };
}
const adminWith = (data: unknown) => {
  const rpc = vi.fn(() => ({ throwOnError: async () => ({ data }) }));
  return { rpc, admin: { rpc } as unknown as AppSupabaseClient };
};
const ACCOUNT = "GET v2/core/accounts/acct_A";

describe("the pro's account", () => {
  it("opens inside Higani, for any trade, and never pays out by itself", async () => {
    const { http, asked } = stripeDouble({
      "POST v2/core/accounts": { id: "acct_A" },
      [ACCOUNT]: details("pending", [
        {
          description: "external_account",
          awaiting_action_from: "user",
          minimum_deadline: { status: "past_due" },
        },
        {
          description: "identity.individual.phone",
          awaiting_action_from: "stripe",
        },
      ]),
    });
    const { admin, rpc } = adminWith(null);
    expect(
      await connectAccount(
        admin,
        business,
        { accountToken: "accttok_1", bankToken: "btok_1" },
        "sk_test_x",
        origin,
        http,
      ),
    ).toEqual({
      ready: false,
      needs: [{ field: "external_account", error: null, later: false }],
    });
    expect(asked.map(({ path }) => path)).toEqual([
      "v2/core/accounts",
      "v1/balance_settings",
      "v1/accounts/acct_A/external_accounts",
      "v2/core/accounts/acct_A",
    ]);
    expect(JSON.parse(asked[0]!.body)).toMatchObject({
      account_token: "accttok_1",
      dashboard: "none",
      defaults: {
        responsibilities: {
          fees_collector: "application",
          losses_collector: "application",
        },
      },
      metadata: { higani_business: business },
    });
    expect(asked[1]!.headers.get("stripe-account")).toBe("acct_A");
    expect(asked[1]!.body).toContain("manual");
    expect(rpc).toHaveBeenLastCalledWith("client_connect_account", {
      p_business_id: business,
      p_account: "acct_A",
      p_ready: false,
    });
  });

  it("asks Stripe nothing before the pro gives something", async () => {
    const { http } = stripeDouble({});
    expect(
      await connectAccount(
        adminWith(null).admin,
        business,
        {},
        "sk_test_x",
        origin,
        http,
      ),
    ).toEqual({ ready: false, needs: [] });
    expect(http).not.toHaveBeenCalled();
  });

  it("is ready once Stripe says both, and never with another's account", async () => {
    const bound = { account: "acct_A", ready: true };
    const { http, asked } = stripeDouble({ [ACCOUNT]: details("active") });
    expect(
      await connectAccount(
        adminWith(bound).admin,
        business,
        {},
        "sk_test_x",
        origin,
        http,
      ),
    ).toEqual({ ready: true, needs: [] });
    expect(asked).toHaveLength(1);
    await expect(
      connectAccount(
        adminWith(bound).admin,
        "90febd5e-2b46-4413-b92b-b44ec5fb2809",
        {},
        "sk_test_x",
        origin,
        http,
      ),
    ).rejects.toMatchObject({ code: "forbidden" });
  });

  it("takes Stripe's tokens only, and no live key without https", () => {
    for (const wrong of [
      { bankToken: "FR1420041010050500013M02606" },
      { accountToken: "ct_1" },
      { firstName: "Lou" },
    ])
      expect(connectInputSchema.safeParse(wrong).success).toBe(false);
    expect(() => platform("sk_live_x", origin)).toThrow();
  });
});

describe("the daily payout", () => {
  const now = new Date("2026-12-29T10:00:00Z");
  const run = async (available: number, held: number, status = "active") => {
    const { http, asked } = stripeDouble({
      [ACCOUNT]: details(status),
      "GET v1/balance": {
        available: [{ amount: available, currency: "eur" }],
      },
    });
    const rpc = vi.fn((name: string) =>
      name === "client_payout_claim"
        ? Promise.resolve({
            data: { businessId: business, account: "acct_A", held },
          })
        : { throwOnError: async () => ({ data: null }) },
    );
    const done = await dispatchPayout(
      { rpc } as unknown as AppSupabaseClient,
      platform("sk_test_x", origin, http),
      now,
    );
    expect(done).toBe(true);
    return asked.find(({ path }) => path === "v1/payouts");
  };

  it("leaves what a visit to come may ask back", async () => {
    const payout = await run(5000, 2000);
    expect(payout?.body).toBe("amount=3000&currency=eur");
    expect(payout?.headers.get("stripe-account")).toBe("acct_A");
    expect(payout?.headers.get("idempotency-key")).toBe(
      "higani:connect:payout:acct_A:2026-12-29",
    );
  });
  it.each([
    [2000, 2000, "active"],
    [1000, 2000, "active"],
    [2099, 2000, "active"],
    [5000, 0, "restricted"],
  ])("sends nothing with %i, %i held, %s", async (available, held, status) => {
    expect(await run(available, held, status)).toBeUndefined();
  });
});
