import { randomUUID } from "node:crypto";

import { beforeAll, expect, it } from "vitest";

import type { SmsUsage } from "@/features/sms/contracts";
import { getSmsUsage, setSmsSender } from "@/features/sms/data";
import { MemorySmsTransport } from "@/features/sms/transport";
import { runSmsOutbox } from "@/features/sms/worker";
import type { AppSupabaseClient } from "@/lib/supabase/types";

import {
  anonClient,
  bookingClient,
  createBusiness,
  createClientRecord,
  createProfessional,
  createService,
  db,
  insertAppointment,
  type Professional,
} from "./support/fixtures";

const NOW = "2040-04-03T16:05:00Z"; // 18:05 Paris, the day before the appointments.
const PERIOD = "2040-04-01";
const PHONE = "+33 (0)6 12 34 56 78";

let owner: Professional;
let outsider: Professional;

beforeAll(async () => {
  owner = await createProfessional("sms-owner");
  outsider = await createProfessional("sms-outsider");
});

async function arrange(phone = PHONE) {
  const { id } = await createBusiness(owner.userId, {
    timezone: "Europe/Paris",
  });
  const serviceId = await createService(id, { durationMinutes: 30 });
  const clientId = await createClientRecord(id, randomUUID() + "@test.local");
  await db.query("update public.clients set phone=$2 where id=$1", [
    clientId,
    phone,
  ]);
  const appointments = await Promise.all(
    [8, 10].map((hour) =>
      insertAppointment({
        businessId: id,
        serviceId,
        clientId,
        startsAt: new Date(Date.UTC(2040, 3, 4, hour)).toISOString(),
        endsAt: new Date(Date.UTC(2040, 3, 4, hour, 30)).toISOString(),
      }),
    ),
  );
  return { id, appointments };
}

// These are existing plans. They must not pollute the bounded global
// welcome queue exercised by the Stripe tests in the same database.
async function provision(
  businessId: string,
  plan: "beta" | "trial" | "core" | "signature",
  used = 0,
  bonus = 0,
  period = PERIOD,
  until = ["core", "signature"].includes(plan) ? "2040-05-01T00:00:00Z" : null,
) {
  await db.query(
    `insert into private.platform_subscriptions(business_id, plan, cadence, source, state, current_period_start, current_period_end, welcomed_at)
     values ($1,$2,'monthly',$3,$4,$5,coalesce($6::timestamptz, '2040-05-01'),now())
     on conflict (business_id) do update set plan=excluded.plan,source=excluded.source,state=excluded.state,current_period_start=excluded.current_period_start,current_period_end=excluded.current_period_end,welcomed_at=excluded.welcomed_at`,
    [
      businessId,
      plan === "core" ? "core" : "signature",
      plan === "beta" ? "legacy" : "billing",
      plan === "trial" ? "trialing" : "active",
      period,
      until,
    ],
  );
  await db.query(
    "insert into public.business_sms_quotas(business_id, included_used, bonus_remaining, period_start, custom_sender) values ($1,$2,$3,$4,$5)",
    [businessId, used, bonus, period, "STUDIOMILA"],
  );
}

async function candidates(id: string, now = NOW) {
  const { rows } = await db.query<{ data: string[] }>(
    "select private.sms_next_candidates_at($1, 20, $2) as data",
    [now, id],
  );
  return rows[0]!.data;
}

async function reserve(id: string, now = NOW) {
  const { rows } = await db.query<{
    data: { recipient: string; sender: string } | null;
  }>("select private.sms_reserve_reminder_at($1, $2) as data", [id, now]);
  return rows[0]!.data;
}

async function finish(id: string, outcome: "sent" | "rejected" | "unknown") {
  const { data, error } = await bookingClient().rpc("sms_finish_reminder", {
    p_appointment_id: id,
    p_outcome: outcome,
  });
  expect(error).toBeNull();
  return data;
}

async function quota(id: string) {
  const { rows } = await db.query(
    "select included_used, bonus_remaining, period_start::text from public.business_sms_quotas where business_id=$1",
    [id],
  );
  return rows[0];
}

// The public RPCs use the real database clock. This test adapter replaces
// only that input, so it can exercise the entire worker at 18:05 every time.
function atFixedClock(): AppSupabaseClient {
  return {
    rpc: async (
      name: string,
      args: {
        p_business_id: string;
        p_appointment_id: string;
        p_outcome: "sent" | "rejected" | "unknown";
      },
    ) => ({
      data:
        name === "sms_next_candidates"
          ? await candidates(args.p_business_id)
          : name === "sms_reserve_reminder"
            ? await reserve(args.p_appointment_id)
            : await finish(args.p_appointment_id, args.p_outcome),
      error: null,
    }),
  } as unknown as AppSupabaseClient;
}

it.each([
  ["06 12 34 56 78", "+33612345678"],
  ["+33 (0)6 12 34 56 78", "+33612345678"],
  ["0033 7 12 34 56 78", "+33712345678"],
  ["+33\u202f7-12.34.56.78", "+33712345678"],
  ["33612345678", "+33612345678"],
  ["+330612345678", null],
  ["01 23 45 67 89", null],
  ["+44 7700900123", null],
  ["0612345678 extension 4", null],
])("normalises French mobiles %s in SQL", async (input, expected) => {
  const { rows } = await db.query("select private.sms_mobile_fr($1) as phone", [
    input,
  ]);
  expect(rows[0]!.phone).toBe(expected);
});

it.each([
  ["missing", 0, 0],
  ["beta", 0, 20],
  ["trial", 0, 20],
  ["core", 50, 0],
  ["signature", 150, 0],
  ["expired", 0, 20],
] as const)(
  "never reaches the transport for %s or exhausted balance",
  async (plan, used, bonus) => {
    const { id } = await arrange();
    if (plan === "expired") {
      await provision(id, "core", used, bonus, PERIOD, "2040-04-02T00:00:00Z");
    } else if (plan !== "missing") {
      await provision(id, plan, used, bonus);
    }
    const transport = new MemorySmsTransport();
    expect(
      await runSmsOutbox(
        { admin: atFixedClock(), transport },
        { businessId: id },
      ),
    ).toMatchObject({
      candidates: 0,
      sent: 0,
    });
    expect(transport.messages).toEqual([]);
  },
);

it("reserves the last Core credit exactly once across two workers", async () => {
  const { id, appointments } = await arrange();
  await provision(id, "core", 49);
  const transport = new MemorySmsTransport();
  const worker = { admin: atFixedClock(), transport };
  await Promise.all([
    runSmsOutbox(worker, { businessId: id }),
    runSmsOutbox(worker, { businessId: id }),
  ]);
  expect(transport.messages).toHaveLength(1);
  expect(transport.messages[0]).toMatchObject({
    sender: "HIGANI",
    recipient: "+33612345678",
    tag: "biz_" + id,
  });
  for (const appointment of appointments)
    expect(await reserve(appointment)).toBeNull();
  expect(await quota(id)).toMatchObject({
    included_used: 50,
    bonus_remaining: 0,
  });
  const { rows } = await db.query(
    "select outcome from public.sms_ledger where business_id=$1",
    [id],
  );
  expect(rows).toEqual([{ outcome: "sent" }]);
});

it("charges one bonus after the included allowance and refunds a refusal exactly once", async () => {
  const { id, appointments } = await arrange();
  await provision(id, "signature", 150, 1);
  expect(await candidates(id)).toEqual(appointments);
  const [reservation, duplicate] = await Promise.all(
    appointments.map((appointment) => reserve(appointment)),
  );
  expect([reservation, duplicate].filter(Boolean)).toHaveLength(1);
  expect(reservation ?? duplicate).toMatchObject({ sender: "STUDIOMILA" });
  expect(await quota(id)).toMatchObject({
    included_used: 150,
    bonus_remaining: 0,
  });
  const reserved = reservation ? appointments[0]! : appointments[1]!;
  expect(await finish(reserved, "rejected")).toBe(true);
  expect(await finish(reserved, "rejected")).toBe(false);
  expect(await reserve(reserved)).toBeNull();
  expect(await quota(id)).toMatchObject({
    included_used: 150,
    bonus_remaining: 1,
  });
});

it("renews the included allowance on the first reservation in a new month and preserves packs", async () => {
  const { id, appointments } = await arrange();
  await provision(id, "core", 50, 6, "2040-03-01");
  await candidates(id);
  expect(await reserve(appointments[0]!)).not.toBeNull();
  expect(await quota(id)).toMatchObject({
    period_start: PERIOD,
    included_used: 1,
    bonus_remaining: 6,
  });
  expect(await finish(appointments[0]!, "unknown")).toBe(true);
  expect(await candidates(id)).toEqual([appointments[1]]);
  expect(await quota(id)).toMatchObject({
    included_used: 1,
    bonus_remaining: 6,
  });
});

it("does not reserve after cancellation, quota change or outside the J-1 window", async () => {
  const { id, appointments } = await arrange();
  await provision(id, "signature");
  expect(await candidates(id, "2040-04-03T15:59:59Z")).toEqual([]);
  expect(await candidates(id, "2040-04-03T16:30:01Z")).toEqual([]);
  await candidates(id);
  await db.query(
    "update public.appointments set status='cancelled' where id=$1",
    [appointments[0]],
  );
  expect(await reserve(appointments[0]!)).toBeNull();
  await db.query(
    "update private.platform_subscriptions set state='trialing' where business_id=$1",
    [id],
  );
  expect(await reserve(appointments[1]!)).toBeNull();
  expect(await quota(id)).toMatchObject({
    included_used: 0,
    bonus_remaining: 0,
  });
});

it("rechecks the date of a rescheduled appointment before sending", async () => {
  const { id, appointments } = await arrange();
  await provision(id, "core");
  await candidates(id);
  await db.query(
    "update public.appointments set starts_at=starts_at+interval '1 day', ends_at=ends_at+interval '1 day' where id=$1",
    [appointments[0]],
  );
  expect(await reserve(appointments[0]!)).toBeNull();
  const nextDay = "2040-04-04T16:05:00Z";
  expect(await candidates(id, nextDay)).toEqual([appointments[0]]);
  expect(await reserve(appointments[0]!, nextDay)).toMatchObject({
    localStartsAt: "05/04/2040 a 10:00",
  });
});

it("keeps a crashed reservation charged and never sends it again", async () => {
  const { id, appointments } = await arrange();
  await provision(id, "core");
  await candidates(id);
  expect(await reserve(appointments[0]!)).not.toBeNull();
  await candidates(
    "00000000-0000-4000-8000-000000000001",
    "2040-04-03T16:08:00Z",
  );
  const pending = await db.query(
    "select outcome from public.sms_ledger where appointment_id=$1",
    [appointments[0]],
  );
  expect(pending.rows).toEqual([{ outcome: "reserved" }]);
  expect(await candidates(id, "2040-04-03T16:08:00Z")).toEqual([
    appointments[1],
  ]);
  expect(await reserve(appointments[0]!)).toBeNull();
  const { rows } = await db.query(
    "select outcome from public.sms_ledger where appointment_id=$1",
    [appointments[0]],
  );
  expect(rows).toEqual([{ outcome: "unknown" }]);
  expect(await quota(id)).toMatchObject({ included_used: 1 });
});

it("reads only its own quota and changes the sender only as an active Signature owner", async () => {
  const { id } = await arrange();
  const baseline: Partial<SmsUsage> = {
    plan: "beta",
    remaining: 0,
    enabled: false,
    sender: "HIGANI",
  };
  expect(await getSmsUsage(owner.client, id)).toMatchObject(baseline);
  await provision(
    id,
    "core",
    0,
    3,
    new Date().toISOString().slice(0, 7) + "-01",
  );
  await expect(setSmsSender(owner.client, id, "NEWMILA")).rejects.toMatchObject(
    { code: "forbidden" },
  );

  await db.query(
    "update private.platform_subscriptions set plan='signature' where business_id=$1",
    [id],
  );
  expect(await setSmsSender(owner.client, id, "NEWMILA")).toMatchObject({
    included: 150,
    remaining: 153,
    sender: "NEWMILA",
  });
  expect(await setSmsSender(owner.client, id, null)).toMatchObject({
    sender: "HIGANI",
  });
  await expect(
    setSmsSender(outsider.client, id, "OTHER"),
  ).rejects.toMatchObject({ code: "forbidden" });
  await expect(getSmsUsage(outsider.client, id)).rejects.toMatchObject({
    code: "forbidden",
  });
  const { error } = await anonClient().rpc("sms_usage", { p_business_id: id });
  expect(error).not.toBeNull();
  const unauthorized = await outsider.client.rpc("sms_reserve_reminder", {
    p_appointment_id: randomUUID(),
  });
  expect(unauthorized.error).not.toBeNull();
});

it.each([
  ["core", 2900, 50],
  ["signature", 4900, 150],
] as const)(
  "grants %s only after the applied billing event, without SMS provisioning",
  async (plan, amount, limit) => {
    const { id } = await arrange();
    const args = { p_business_id: id };
    // Paid now, not at the end of a free trial (free-trial.test.ts).
    await db.query(
      "update private.platform_trials set settled_at = now() where business_id = $1",
      [id],
    );
    const summary = await owner.client
      .rpc("platform_billing_summary", args)
      .throwOnError();
    const revision = (summary.data as { revision: number }).revision;
    const quote = await owner.client
      .rpc("platform_quote_change", {
        ...args,
        p_target_plan: plan,
        p_target_cadence: "monthly",
        p_expected_revision: revision,
        p_promo_code: "",
      })
      .throwOnError();
    const command = await owner.client
      .rpc("platform_confirm_change", {
        ...args,
        p_expected_revision: revision,
        p_quote_id: (quote.data as { quoteId: string }).quoteId,
        p_operation_id: randomUUID(),
      })
      .throwOnError();
    const event = {
      commandId: (command.data as { commandId: string }).commandId,
      kind: "payment_succeeded",
      sourceVersion: 1,
      amountMinor: amount,
      eventId: randomUUID(),
    };
    const service = bookingClient();
    expect(
      (
        await service.rpc("platform_ingest_event", {
          p_event: { ...event, eventId: randomUUID(), amountMinor: 1 },
        })
      ).data,
    ).toBe("staged");
    expect(await getSmsUsage(owner.client, id)).toMatchObject({
      remaining: 0,
      enabled: false,
    });
    for (let i = 0; i < 2; i++) {
      expect(
        (await service.rpc("platform_ingest_event", { p_event: event })).data,
      ).toBe("applied");
      expect(await getSmsUsage(owner.client, id)).toMatchObject({
        plan,
        included: limit,
        remaining: limit,
        enabled: true,
      });
    }
    await db.query(
      "update private.platform_subscriptions set state='past_due', grace_until=now()+interval '1 week' where business_id=$1",
      [id],
    );
    expect(await getSmsUsage(owner.client, id)).toMatchObject({
      remaining: 0,
      enabled: false,
    });
  },
);

it("creates the counter lazily and keeps usage on an upgrade, then stops at cancellation", async () => {
  const { id, appointments } = await arrange();
  await db.query(
    `insert into private.platform_subscriptions(business_id,plan,cadence,source,state,current_period_start,current_period_end,cancel_at,welcomed_at)
 values ($1,'core','yearly','billing','active','2040-01-01','2041-01-01','2040-04-03T16:06Z',now())`,
    [id],
  );
  expect(await candidates(id)).toEqual(appointments);
  expect(await reserve(appointments[0]!)).not.toBeNull();
  await db.query(
    "update private.platform_subscriptions set plan='signature' where business_id=$1",
    [id],
  );
  expect(await reserve(appointments[1]!, "2040-04-03T16:06:00Z")).toBeNull();
  expect(await reserve(appointments[1]!)).not.toBeNull();
  expect(await quota(id)).toMatchObject({ included_used: 2 });
});

it("stops SMS reminders when the owner turns them off and resumes when turned back on", async () => {
  const { id, appointments } = await arrange();
  await provision(id, "signature");
  expect(await candidates(id)).toHaveLength(2);

  const off = await owner.client.rpc("set_reminder_settings", {
    p_business_id: id,
    p_sms: false,
  });
  expect(off).toMatchObject({
    error: null,
    data: { emailRemindersEnabled: true, smsRemindersEnabled: false },
  });
  expect(await reserve(appointments[0]!)).toBeNull();
  expect(await candidates(id)).toEqual([]);
  expect(await quota(id)).toMatchObject({ included_used: 0 });

  // Only the owner or an admin chooses.
  const foreign = await outsider.client.rpc("set_reminder_settings", {
    p_business_id: id,
    p_sms: true,
  });
  expect(foreign.error?.message).toBe("forbidden");

  await owner.client.rpc("set_reminder_settings", {
    p_business_id: id,
    p_sms: true,
  });
  expect(await reserve(appointments[0]!)).not.toBeNull();
});
