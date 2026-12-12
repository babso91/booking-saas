import { createHmac, randomUUID } from "node:crypto";

import { createClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";

import { POST as stripeWebhook } from "@/app/api/billing/stripe/route";
import type { AppSupabaseClient } from "@/lib/supabase/types";
import type { Database } from "@/types/database.generated";

import {
  createBusiness,
  createProfessional,
  db,
  env,
  type Professional,
  type TestBusiness,
} from "./support/fixtures";

// Stripe as the payment rail (docs/PLATFORM_BILLING_CONTRACT.md, "Stripe"):
// what the owner pays, her customer linked once, the renewals the clock
// charges. Stripe itself is not called here.

const service = createClient<Database>(env.apiUrl, env.serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
}) as AppSupabaseClient;

type Rpc = { data: unknown; error: { message: string } | null };
const call = (client: AppSupabaseClient, fn: string, args: object) =>
  (client.rpc as unknown as (f: string, a: object) => Promise<Rpc>)(fn, args);
async function ok<T>(promise: Promise<Rpc>): Promise<T> {
  const { data, error } = await promise;
  if (error) throw new Error(error.message);
  return data as T;
}
const refused = async (promise: Promise<Rpc>) => (await promise).error?.message;

type Renewal = { businessId: string; customerId: string; amountMinor: number };

// Customer ids are unique across runs on the same database.
const run = randomUUID().replaceAll("-", "").slice(0, 12);
const first = `cus_First${run}`;

let owner: Professional;
let business: TestBusiness;

/** Her change to Signature monthly, waiting for its payment: its command id. */
async function requestedChange() {
  const summary = await ok<{ revision: number }>(
    call(owner.client, "platform_billing_summary", {
      p_business_id: business.id,
    }),
  );
  const quote = await ok<{ quoteId: string; revision: number }>(
    call(owner.client, "platform_quote_change", {
      p_business_id: business.id,
      p_target_plan: "signature",
      p_target_cadence: "monthly",
      p_expected_revision: summary.revision,
      p_promo_code: null,
    }),
  );
  const command = await ok<{ commandId: string; status: string }>(
    call(owner.client, "platform_confirm_change", {
      p_business_id: business.id,
      p_quote_id: quote.quoteId,
      p_expected_revision: quote.revision,
      p_operation_id: randomUUID(),
    }),
  );
  expect(command.status).toBe("requested");
  return command.commandId;
}

const dueFor = async (id: string) =>
  (await ok<Renewal[]>(call(service, "platform_due_renewals", {}))).filter(
    (renewal) => renewal.businessId === id,
  );

beforeAll(async () => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = env.serviceRoleKey;
  process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
  process.env.NEXT_PUBLIC_SUPABASE_URL = env.apiUrl;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = env.anonKey;
  owner = await createProfessional("stripe-owner");
  business = await createBusiness(owner.userId);
});

describe("Stripe payment rail", () => {
  it("gives the owner what to pay for her open change, never for another's or a closed one", async () => {
    const commandId = await requestedChange();
    const target = await ok<Record<string, unknown>>(
      call(owner.client, "platform_checkout_target", {
        p_business_id: business.id,
        p_command_id: commandId,
      }),
    );
    expect(target).toMatchObject({
      commandId,
      plan: "signature",
      cadence: "monthly",
      amountMinor: 4900,
      currency: "EUR",
      customerId: null,
    });

    const admin = await createProfessional("stripe-admin");
    await db.query(
      "insert into public.business_members (business_id, user_id, role) values ($1, $2, 'admin')",
      [business.id, admin.userId],
    );
    expect(
      await refused(
        call(admin.client, "platform_checkout_target", {
          p_business_id: business.id,
          p_command_id: commandId,
        }),
      ),
    ).toBe("permission_denied");
    expect(
      await refused(
        call(admin.client, "platform_stripe_customer", {
          p_business_id: business.id,
        }),
      ),
    ).toBe("permission_denied");

    const stranger = await createProfessional("stripe-stranger");
    const elsewhere = await createBusiness(stranger.userId);
    expect(
      await refused(
        call(stranger.client, "platform_checkout_target", {
          p_business_id: elsewhere.id,
          p_command_id: commandId,
        }),
      ),
    ).toBe("billing_state_changed");

    // Quoted under Stripe's minimum (before the 0.50 EUR floor): never payable.
    await db.query(
      "update private.platform_change_commands set due_now_minor = 49 where id = $1",
      [commandId],
    );
    expect(
      await refused(
        call(owner.client, "platform_checkout_target", {
          p_business_id: business.id,
          p_command_id: commandId,
        }),
      ),
    ).toBe("billing_state_changed");
    await db.query(
      "update private.platform_change_commands set due_now_minor = 4900 where id = $1",
      [commandId],
    );

    // About to lapse: no payment page could close before it.
    await db.query(
      "update private.platform_change_commands set expires_at = now() + interval '20 minutes' where id = $1",
      [commandId],
    );
    expect(
      await refused(
        call(owner.client, "platform_checkout_target", {
          p_business_id: business.id,
          p_command_id: commandId,
        }),
      ),
    ).toBe("billing_state_changed");
    await call(owner.client, "platform_cancel_scheduled", {
      p_business_id: business.id,
      p_command_id: commandId,
      p_operation_id: randomUUID(),
    });
  });

  it("links her Stripe customer once, through the service only", async () => {
    expect(
      await refused(
        call(owner.client, "platform_link_stripe_customer", {
          p_business_id: business.id,
          p_customer_id: "cus_Owner",
        }),
      ),
    ).toBeTruthy();
    expect(
      await ok(
        call(service, "platform_link_stripe_customer", {
          p_business_id: business.id,
          p_customer_id: first,
        }),
      ),
    ).toBe(first);
    expect(
      await ok(
        call(service, "platform_link_stripe_customer", {
          p_business_id: business.id,
          p_customer_id: `cus_Race${run}`,
        }),
      ),
    ).toBe(first);
    expect(
      await ok(
        call(owner.client, "platform_stripe_customer", {
          p_business_id: business.id,
        }),
      ),
    ).toBe(first);
    await expect(
      db.query(
        "update private.platform_subscriptions set stripe_customer_id = 'not-a-customer' where business_id = $1",
        [business.id],
      ),
    ).rejects.toThrow(/check constraint/);
  });

  it("lists the renewals due: paying, ended period, not cancelled then, at the scheduled downgrade's price", async () => {
    expect(
      await refused(call(owner.client, "platform_due_renewals", {})),
    ).toBeTruthy();
    await db.query(
      `update private.platform_subscriptions
       set source = 'billing', state = 'active', plan = 'signature', cadence = 'monthly',
           price_version_id = 'sig_m_v1', cancel_at = null,
           current_period_start = now() - interval '1 month',
           current_period_end = now() + interval '1 day'
       where business_id = $1`,
      [business.id],
    );
    expect(await dueFor(business.id)).toEqual([]);

    await db.query(
      "update private.platform_subscriptions set current_period_end = now() - interval '1 minute' where business_id = $1",
      [business.id],
    );
    expect(await dueFor(business.id)).toMatchObject([
      { customerId: first, amountMinor: 4900 },
    ]);

    await db.query(
      `insert into private.platform_quotes (id, business_id, current_plan, current_cadence,
         target_price_version_id, due_now_minor, next_charge_at, next_charge_minor, recurring_minor,
         effective_mode, effective_at, restarts_period, subscription_revision, expires_at)
       select $2, $1, 'signature', 'monthly', 'core_m_v1', 0, s.current_period_end,
         2900, 2900, 'end_of_period', s.current_period_end, false, s.revision, now() + interval '15 minutes'
       from private.platform_subscriptions s where s.business_id = $1`,
      [business.id, `q_down${run}`],
    );
    await db.query(
      `insert into private.platform_change_commands (business_id, quote_id, operation_id, status,
         target_plan, target_cadence, target_price_version_id, due_now_minor, effective_at)
       select $1, $2, gen_random_uuid(), 'scheduled', 'core', 'monthly',
         'core_m_v1', 0, s.current_period_end
       from private.platform_subscriptions s where s.business_id = $1`,
      [business.id, `q_down${run}`],
    );
    expect(await dueFor(business.id)).toMatchObject([{ amountMinor: 2900 }]);

    await db.query(
      "update private.platform_subscriptions set cancel_at = current_period_end where business_id = $1",
      [business.id],
    );
    expect(await dueFor(business.id)).toEqual([]);
  });

  it("applies her change from Stripe's signed checkout event, once, and welcomes her once; refuses an unsigned one", async () => {
    const mailpit = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
    process.env.EMAIL_TRANSPORT = "mailpit";
    process.env.EMAIL_FROM = "Higani <bonjour@higani.test>";
    process.env.MAILPIT_URL = mailpit;
    const welcomes = async () =>
      (
        (await (
          await fetch(
            `${mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${owner.email}" subject:"Bienvenue dans Higani"`)}`,
          )
        ).json()) as { messages_count: number }
      ).messages_count;
    const webhookSecret = "whsec_integration0123456789";
    process.env.STRIPE_SECRET_KEY = "sk_test_integration0123456789";
    process.env.STRIPE_WEBHOOK_SECRET = webhookSecret;
    await db.query(
      "update private.platform_subscriptions set source = 'legacy', state = 'active', cancel_at = null, welcomed_at = null, current_period_end = now() + interval '1 month' where business_id = $1",
      [business.id],
    );
    await db.query(
      "update private.platform_change_commands set status = 'cancelled' where business_id = $1 and status in ('requested', 'scheduled')",
      [business.id],
    );
    const commandId = await requestedChange();
    const raw = JSON.stringify({
      id: `evt_${run}`,
      type: "checkout.session.completed",
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: `cs_${run}`,
          payment_status: "paid",
          amount_total: 4900,
          currency: "eur",
          metadata: { commandId, businessId: business.id },
        },
      },
    });
    const post = (signature: string) =>
      stripeWebhook(
        new Request("http://localhost/api/billing/stripe", {
          method: "POST",
          headers: { "stripe-signature": signature },
          body: raw,
        }),
      );
    const t = Math.floor(Date.now() / 1000);
    const signature = `t=${t},v1=${createHmac("sha256", webhookSecret).update(`${t}.${raw}`).digest("hex")}`;

    expect((await post(`t=${t},v1=00`)).status).toBe(401);
    const first = await post(signature);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ outcome: "applied" });
    expect(await (await post(signature)).json()).toEqual({
      outcome: "applied",
    });
    const { rows } = await db.query(
      "select s.plan, s.source, (select status from private.platform_change_commands where id = $2) status from private.platform_subscriptions s where s.business_id = $1",
      [business.id, commandId],
    );
    expect(rows[0]).toEqual({
      plan: "signature",
      source: "billing",
      status: "applied",
    });
    expect(await welcomes()).toBe(1);
    // Paid through Stripe: a real invoice.
    expect(
      (
        await db.query(
          "select simulated from private.platform_invoices where event_id = $1",
          [`checkout.session.completed:cs_${run}`],
        )
      ).rows,
    ).toEqual([{ simulated: false }]);

    // Welcomed: nothing left to claim, also for the clock; never the owner.
    expect(
      await ok(
        call(service, "platform_claim_welcome", { p_business_id: business.id }),
      ),
    ).toEqual([]);
    expect(
      await refused(
        call(owner.client, "platform_claim_welcome", {
          p_business_id: business.id,
        }),
      ),
    ).toBeTruthy();

    // Two deliveries at once: one claim only. Settled to retry: the clock
    // takes it; a claim left by a stopped process expires and is taken again.
    await db.query(
      "update private.platform_subscriptions set welcomed_at = null, welcome_claimed_at = null where business_id = $1",
      [business.id],
    );
    type Claim = { business_id: string; claimed_at: string; email: string };
    const claim = (id: string | null) =>
      ok<Claim[]>(
        call(service, "platform_claim_welcome", { p_business_id: id }),
      );
    const settle = (claimedAt: string, sent: boolean) =>
      ok(
        call(service, "platform_settle_welcome", {
          p_business_id: business.id,
          p_claimed_at: claimedAt,
          p_sent: sent,
        }),
      );
    const both = await Promise.all([claim(business.id), claim(business.id)]);
    expect(both.map((rows) => rows.length).sort()).toEqual([0, 1]);
    const winner = both.flat()[0]!;
    expect(await settle(winner.claimed_at, false)).toBe(true);
    const retried = (await claim(null)).find(
      (r) => r.business_id === business.id,
    );
    expect(retried).toMatchObject({
      business_id: business.id,
      email: owner.email,
    });
    expect(await claim(business.id)).toEqual([]);

    // A claim left by a stopped process expires and is taken again; its late
    // settlement then changes nothing.
    await db.query(
      "update private.platform_subscriptions set welcome_claimed_at = now() - interval '16 minutes' where business_id = $1",
      [business.id],
    );
    const stale = (
      await db.query(
        "select to_jsonb(welcome_claimed_at) #>> '{}' t from private.platform_subscriptions where business_id = $1",
        [business.id],
      )
    ).rows[0].t as string;
    const taken = await claim(business.id);
    expect(taken).toHaveLength(1);
    expect(await settle(stale, false)).toBe(false);
    expect(await claim(business.id)).toEqual([]);
    expect(await settle(taken[0]!.claimed_at, true)).toBe(true);
    expect((await claim(null)).some((r) => r.business_id === business.id)).toBe(
      false,
    );
    delete process.env.EMAIL_TRANSPORT;
    delete process.env.EMAIL_FROM;
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;
  });

  it("checks her renewal against the amount the clock noted when charging, not the price at the event", async () => {
    await db.query(
      `update private.platform_subscriptions
       set source = 'billing', state = 'active', plan = 'signature', cadence = 'monthly',
           price_version_id = 'sig_m_v1', cancel_at = null,
           current_period_start = now() - interval '1 month',
           current_period_end = now() - interval '1 minute'
       where business_id = $1`,
      [business.id],
    );
    await db.query(
      "update private.platform_change_commands set status = 'cancelled' where business_id = $1 and status in ('requested', 'scheduled')",
      [business.id],
    );
    const { rows } = await db.query(
      // As platform_due_renewals gives it (microseconds included).
      "select to_jsonb(current_period_end) #>> '{}' pe, current_period_end from private.platform_subscriptions where business_id = $1",
      [business.id],
    );
    const periodEnd = rows[0].current_period_end as Date;
    const pe = rows[0].pe as string;
    const renewal = (id: string, amountMinor: number, renewalOf = pe) =>
      call(service, "platform_ingest_event", {
        p_event: {
          eventId: `payment_intent.succeeded:pi_${id}${run}`,
          kind: "renewal_succeeded",
          businessId: business.id,
          sourceVersion: Math.floor(Date.now() / 1000) + 10_000,
          amountMinor,
          currency: "EUR",
          renewalOf,
        },
      });
    const reserve = (client: AppSupabaseClient, periodEnd: string) =>
      call(client, "platform_reserve_renewal_charge", {
        p_business_id: business.id,
        p_period_end: periodEnd,
        p_amount_minor: 1234,
      });

    // Not reserved: the price now decides; another amount grants nothing.
    expect(await ok(renewal("unreserved", 1234))).toBe("rejected");

    expect(await refused(reserve(owner.client, pe))).toBeTruthy();
    expect(
      await ok(
        reserve(
          service,
          new Date(periodEnd.getTime() - 86_400_000).toISOString(),
        ),
      ),
    ).toBeNull();
    // Two overlapping runs: one attempt only.
    const runs = await Promise.all([
      reserve(service, pe),
      reserve(service, pe),
    ]);
    expect(runs.filter((r) => r.data !== null)).toHaveLength(1);

    // Another period's payment grants nothing.
    expect(
      await ok(
        renewal(
          "other",
          1234,
          new Date(periodEnd.getTime() - 86_400_000).toISOString(),
        ),
      ),
    ).toBe("staged");

    // Her team changed since the charge: the reserved amount is what she paid.
    expect(await ok(renewal("paid", 1234))).toBe("applied");
    const after = await db.query(
      "select current_period_start, state from private.platform_subscriptions where business_id = $1",
      [business.id],
    );
    expect(after.rows[0]).toEqual({
      current_period_start: periodEnd,
      state: "active",
    });

    // The same payment delivered again (another Stripe event, same intent):
    // one period, one invoice.
    const invoices = async () =>
      (
        await db.query(
          "select count(*)::int n from private.platform_invoices where business_id = $1",
          [business.id],
        )
      ).rows[0].n as number;
    const before = await invoices();
    expect(await ok(renewal("paid", 1234))).toBe("applied");
    expect(await invoices()).toBe(before);
  });
});
