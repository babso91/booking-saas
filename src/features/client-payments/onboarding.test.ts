import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppSupabaseClient } from "@/lib/supabase/types";
import { connectInputSchema } from "./contracts";
import { connectAccount, statementName } from "./onboarding";
import { dispatchPayout } from "./payouts";
import { platform } from "./stripe-api";

const business = "90febd5e-2b46-4413-b92b-b44ec5fb2802";
const origin = "http://localhost:3000";
const page = { name: "L’Atelier d’Élo", url: "https://higani.test/b/elo" };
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
    const found = answers[`${init?.method} ${path.split("?")[0]}`];
    const answer =
      (typeof found === "function" ? found(path) : found) ??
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
      "POST v1/account_sessions": { client_secret: "accs_secret" },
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
        page,
        { accountToken: "accttok_1", form: true },
        "sk_test_x",
        origin,
        http,
      ),
    ).toEqual({
      opened: true,
      ready: false,
      needs: [{ field: "external_account", error: null, later: false }],
      clientSecret: "accs_secret",
      owing: false,
    });
    expect(asked.map(({ path }) => path)).toEqual([
      "v2/core/accounts",
      "v1/balance_settings",
      "v2/core/accounts/acct_A",
      "v1/account_sessions",
    ]);
    expect(JSON.parse(asked[0]!.body)).toMatchObject({
      account_token: "accttok_1",
      dashboard: "none",
      configuration: {
        merchant: { statement_descriptor: { descriptor: "L ATELIER D ELO" } },
      },
      defaults: {
        profile: { business_url: "https://higani.test/b/elo" },
        responsibilities: {
          fees_collector: "stripe",
          losses_collector: "stripe",
        },
      },
      metadata: { higani_business: business },
    });
    // Money given back from Stripe's list would escape Higani's accounts.
    expect(
      new URLSearchParams(asked[3]!.body).get(
        "components[payments][features][refund_management]",
      ),
    ).toBe("false");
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
        page,
        {},
        "sk_test_x",
        origin,
        http,
      ),
    ).toEqual({ opened: false, ready: false, needs: [] });
    expect(http).not.toHaveBeenCalled();
  });

  it("is ready once Stripe says both, and never with another's account", async () => {
    const bound = { account: "acct_A", ready: true };
    const { http, asked } = stripeDouble({ [ACCOUNT]: details("active") });
    expect(
      await connectAccount(
        adminWith(bound).admin,
        business,
        page,
        {},
        "sk_test_x",
        origin,
        http,
      ),
    ).toEqual({ opened: true, ready: true, needs: [] });
    expect(asked).toHaveLength(1);
    await expect(
      connectAccount(
        adminWith(bound).admin,
        "90febd5e-2b46-4413-b92b-b44ec5fb2809",
        page,
        {},
        "sk_test_x",
        origin,
        http,
      ),
    ).rejects.toMatchObject({ code: "forbidden" });
  });

  it.each([
    [{ available: [{ amount: -5960, currency: "eur" }] }, true],
    [{ available: [{ amount: 0, currency: "eur" }] }, false],
    // Stripe does not answer, or answers something else: the form still opens.
    [undefined, false],
    [{ available: "?" }, false],
  ])("says when the balance is below zero (case %#)", async (answer, owing) => {
    const { http } = stripeDouble({
      [ACCOUNT]: details("active"),
      "POST v1/account_sessions": { client_secret: "accs_secret" },
      "GET v1/balance": answer,
    });
    const opened = await connectAccount(
      adminWith({ account: "acct_A", ready: true }).admin,
      business,
      page,
      { form: true },
      "sk_test_x",
      origin,
      http,
    );
    expect(opened).toMatchObject({ clientSecret: "accs_secret", owing });
  });

  it("opens no form on an account that is another's", async () => {
    const { http, asked } = stripeDouble({ [ACCOUNT]: details("active") });
    await expect(
      connectAccount(
        adminWith({ account: "acct_A", ready: true }).admin,
        "90febd5e-2b46-4413-b92b-b44ec5fb2809",
        page,
        { form: true },
        "sk_test_x",
        origin,
        http,
      ),
    ).rejects.toMatchObject({ code: "forbidden" });
    expect(asked.map(({ path }) => path)).not.toContain("v1/account_sessions");
  });

  it.each([
    ["L’Atelier d’Élo", "L ATELIER D ELO"],
    ["Cœur & Âme", "COEUR & AME"],
    ["Les mains en or de Paris 11e", "LES MAINS EN OR DE PAR"],
    ["Élo", undefined],
    ["12345", undefined],
    ["美容院", undefined],
  ])("names %s on the bank statement", (name, expected) => {
    expect(statementName(name)).toBe(expected);
  });

  it("takes Stripe's tokens only, and no live key without https", () => {
    for (const wrong of [
      { bankToken: "btok_1" },
      { form: "yes" },
      { accountToken: "ct_1" },
      { firstName: "Lou" },
    ])
      expect(connectInputSchema.safeParse(wrong).success).toBe(false);
    expect(() => platform("sk_live_x", origin)).toThrow();
  });
});

describe("the daily payout", () => {
  beforeEach(() => vi.stubEnv("STRIPE_CONNECT_PAYOUTS", "on"));
  afterEach(() => vi.unstubAllEnvs());
  const now = new Date("2026-12-29T10:00:00Z");
  const CHECKOUT = "3f1b8c52-1d6e-4a70-9a43-5d1f0f5f9e11";
  const paid = (id: string, status = "succeeded") => ({
    id,
    object: "payment_intent",
    status,
    amount: 1800,
    livemode: false,
    metadata: { checkout: CHECKOUT },
  });
  const run = async (
    available: number,
    held: number,
    status = "active",
    { unheard = [] as string[], list = {} as unknown } = {},
  ) => {
    const { http, asked } = stripeDouble({
      [ACCOUNT]: details(status),
      "GET v1/payment_intents": list,
      "GET v1/balance": {
        available: [{ amount: available, currency: "eur" }],
      },
    });
    const rpc = vi.fn((name: string) =>
      name === "client_payout_claim"
        ? Promise.resolve({
            data: { businessId: business, account: "acct_A", held, unheard },
          })
        : name === "client_checkout_confirm"
          ? Promise.resolve({ data: "refund_due" })
          : { throwOnError: async () => ({ data: null }) },
    );
    const done = await dispatchPayout(
      { rpc } as unknown as AppSupabaseClient,
      platform("sk_test_x", origin, http),
      now,
    );
    expect(done).toBe(true);
    const payout = asked.find(({ path }) => path === "v1/payouts");
    return { payout, rpc };
  };

  it("leaves what a visit to come may ask back", async () => {
    const { payout } = await run(5000, 2000);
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
    expect((await run(available, held, status)).payout).toBeUndefined();
  });
  it.each([undefined, "", "off", "true", "ON"])(
    "never leaves unless switched on (%s)",
    async (value) => {
      vi.stubEnv("STRIPE_CONNECT_PAYOUTS", value);
      expect((await run(5000, 0)).payout).toBeUndefined();
    },
  );
  it("finds a payment whose event was lost, and keeps its money", async () => {
    const { payout, rpc } = await run(5000, 0, "active", {
      unheard: ["pi_lost", "pi_left"],
      list: {
        has_more: false,
        data: [
          paid("pi_known"),
          paid("pi_lost"),
          paid("pi_left", "requires_payment_method"),
        ],
      },
    });
    expect(payout?.body).toBe("amount=3200&currency=eur");
    const heard = (rpc.mock.calls as unknown[][]).filter(
      ([name]) => name === "client_checkout_confirm",
    );
    expect(heard).toEqual([
      [
        "client_checkout_confirm",
        {
          p_id: CHECKOUT,
          p_account: "acct_A",
          p_event: "found:pi_lost",
          p_object: paid("pi_lost"),
        },
      ],
    ]);
  });
  it("reads every page before it pays out", async () => {
    const pages: string[] = [];
    const list = (path: string) => {
      pages.push(new URLSearchParams(path.split("?")[1]).toString());
      return pages.length === 1
        ? { has_more: true, data: [paid("pi_new"), paid("pi_known")] }
        : { has_more: false, data: [paid("pi_lost")] };
    };
    const unheard = ["pi_lost"];
    const { payout } = await run(5000, 0, "active", { unheard, list });
    expect(payout?.body).toBe("amount=3200&currency=eur");
    expect(pages).toHaveLength(2);
    expect(pages[1]).toContain("starting_after=pi_known");
  });
  it.each([{}, { has_more: false, data: [paid("pi_known")] }])(
    "pays nothing out while Stripe cannot say (case %#)",
    async (list) => {
      const unheard = ["pi_lost"];
      const { payout } = await run(5000, 0, "active", { unheard, list });
      expect(payout).toBeUndefined();
    },
  );
});
