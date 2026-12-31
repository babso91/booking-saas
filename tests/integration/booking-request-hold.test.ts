import { randomUUID } from "node:crypto";

import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { setAllServicesApproval } from "@/features/catalog/data/catalog";
import { duplicateService } from "@/features/services/data/services";
import type { Json } from "@/types/database.generated";

import {
  anonClient,
  bookingClient,
  createBusiness,
  createProfessional,
  createService,
  dateInDays,
  db,
  everyDay,
  randomIp,
  setWeeklyHours,
  type Professional,
  type TestBusiness,
} from "./support/fixtures";

// A request holds its slot until it is answered or lapses
// (20270117100000_booking_request_hold, docs/MANUAL_APPROVAL_PHOTOS_CONTRACT.md).

let owner: Professional;
let stranger: Professional;
let pro: TestBusiness;
let onRequest: string;
let direct: string;
let day = 5;
let slot: string;

const at = (hour: number) => `${dateInDays(day)}T${hour}:00:00.000Z`;

function ask(extra: Record<string, unknown> = {}, ip = randomIp()) {
  return bookingClient().rpc("create_booking_request", {
    p_booking: {
      slug: pro.slug,
      serviceId: onRequest,
      startsAt: slot,
      firstName: "Inès",
      email: `ines-${randomUUID()}@example.test`,
      requestId: randomUUID(),
      ...extra,
    } as Json,
    p_brief: "Mon projet",
    p_photos: [],
    p_client_ip: ip,
  });
}

async function asked(extra: Record<string, unknown> = {}) {
  const { data, error } = await ask(extra);
  if (error) throw new Error(error.message);
  return data as { id: string; expires_at: string; replayed: boolean };
}

const book = (startsAt = slot) =>
  bookingClient().rpc("create_public_booking", {
    p_slug: pro.slug,
    p_service_id: direct,
    p_starts_at: startsAt,
    p_first_name: "Zoé",
    p_email: `zoe-${randomUUID()}@example.test`,
    p_request_id: randomUUID(),
    p_client_ip: randomIp(),
  });

const approve = (id: string, extra: object = {}, who = owner) =>
  who.client.rpc("approve_booking_request", {
    p_business_id: pro.id,
    p_booking_request_id: id,
    ...extra,
  });

const decline = (id: string, reason?: string, who = owner) =>
  who.client.rpc("decline_booking_request", {
    p_business_id: pro.id,
    p_booking_request_id: id,
    p_reason: reason,
  });

const row = async (id: string) =>
  (await db.query("select * from public.booking_requests where id = $1", [id]))
    .rows[0];

const lapse = (id: string) =>
  db.query(
    "update public.booking_requests set expires_at = now() - interval '1 minute' where id = $1",
    [id],
  );

const claim = async (id: string) => {
  const { data, error } = await bookingClient().rpc(
    "booking_request_claim_notices",
    { p_request_id: id },
  );
  if (error) throw new Error(error.message);
  return data;
};

beforeAll(async () => {
  owner = await createProfessional("request-hold");
  stranger = await createProfessional("request-stranger");
  pro = await createBusiness(owner.userId, {
    timezone: "UTC",
    settings: { slot_interval_minutes: 60, buffer_minutes: 0 },
  });
  await setWeeklyHours(pro.id, everyDay(["08:00", "20:00"]));
  onRequest = await createService(pro.id, { name: "Projet" });
  direct = await createService(pro.id, { name: "Direct" });
  await db.query(
    "update public.services set requires_approval = true where id = $1",
    [onRequest],
  );
});

beforeEach(() => {
  day += 1;
  slot = at(10);
});

describe("asking", () => {
  it("holds the slot for 24 h, for everybody", async () => {
    const request = await asked();
    const left = new Date(request.expires_at).getTime() - Date.now();
    expect(left).toBeGreaterThan(23.9 * 3_600_000);
    expect(left).toBeLessThanOrEqual(24 * 3_600_000 + 5_000);

    expect((await book()).error?.message).toBe("slot_unavailable");
    expect((await ask()).error?.message).toBe("slot_unavailable");
    expect((await book(at(11))).error).toBeNull();

    const { data } = await anonClient().rpc("get_available_slots", {
      p_slug: pro.slug,
      p_service_id: direct,
      p_date: dateInDays(day),
    } as never);
    const free = (data ?? []).map((s) => new Date(s.starts_at).getUTCHours());
    expect(free).toContain(9);
    expect(free).not.toContain(10);
  });

  it("tells the professional what holds the slot she books or moves to", async () => {
    await asked();
    const { data: client } = await owner.client
      .from("clients")
      .insert({ business_id: pro.id, first_name: "Zoé" })
      .select("id")
      .single();
    const create = (startsAt: string) =>
      owner.client.rpc("agenda_create_appointment", {
        p_business_id: pro.id,
        p_client_id: client!.id,
        p_service_id: direct,
        p_starts_at: startsAt,
        p_request_id: randomUUID(),
      } as never);
    expect((await create(slot)).error?.message).toBe("booking_request_held");
    expect((await create(at(14))).error).toBeNull();
  });

  it("two at the same instant: one only", async () => {
    const answers = await Promise.all([ask(), ask(), book()]);
    expect(answers.filter((a) => !a.error)).toHaveLength(1);
  });

  it("is replayed, not asked twice", async () => {
    const same = { requestId: randomUUID(), email: "lea@example.test" };
    const first = await asked(same);
    const again = await asked(same);
    expect(again).toMatchObject({ id: first.id, replayed: true });
  });

  it("checks what a booking checks", async () => {
    expect((await ask({ startsAt: at(23) })).error?.message).toBe(
      "slot_unavailable",
    );
    expect((await ask({ expectedPriceCents: 1 })).error?.message).toBe(
      "quote_changed",
    );
    expect((await ask({ serviceId: direct })).error?.message).toBe(
      "approval_not_required",
    );
    const { rows } = await db.query(
      "select 1 from public.appointments where business_id = $1 and starts_at >= $2 and starts_at < $2::timestamptz + interval '1 day'",
      [pro.id, `${dateInDays(day)}T00:00:00Z`],
    );
    expect(rows).toHaveLength(0);
  });

  it("two waiting at most per person, and a new one once answered", async () => {
    const email = `mia-${randomUUID()}@example.test`;
    const first = await asked({ email });
    await asked({ email, startsAt: at(12) });
    const third = { email: email.toUpperCase(), startsAt: at(14) };
    expect((await ask(third)).error?.message).toBe("rate_limited");
    expect((await decline(first.id)).error).toBeNull();
    expect((await ask(third)).error).toBeNull();
  });

  it("three a day at most per network for one business", async () => {
    const ip = randomIp();
    for (const hour of [10, 12, 14]) {
      expect((await ask({ startsAt: at(hour) }, ip)).error).toBeNull();
    }
    expect((await ask({ startsAt: at(16) }, ip)).error?.message).toBe(
      "rate_limited",
    );
  });

  it("is reserved to the server", async () => {
    const { error } = await anonClient().rpc("create_booking_request", {
      p_booking: {},
      p_brief: "",
      p_photos: [],
      p_client_ip: randomIp(),
    });
    expect(error?.code).toBe("42501");
  });
});

describe("answering", () => {
  it("yes: the appointment, its confirmation, and nothing more to answer", async () => {
    const request = await asked({ phone: "0612345678" });
    expect(await claim(request.id)).toHaveLength(2);
    const { data, error } = await approve(request.id, {
      p_duration_minutes: 90,
      p_price_cents: 6000,
    });
    expect(error).toBeNull();
    const { appointment_id } = data as { appointment_id: string };
    const { rows } = await db.query(
      `select a.status, a.duration_minutes_snapshot, a.price_cents_snapshot, a.client_phone_snapshot,
         (select count(*)::int from public.email_events e
          where e.appointment_id = a.id and e.type = 'booking_confirmation') as confirmations
       from public.appointments a where a.id = $1`,
      [appointment_id],
    );
    expect(rows[0]).toEqual({
      status: "confirmed",
      duration_minutes_snapshot: 90,
      price_cents_snapshot: 6000,
      client_phone_snapshot: "0612345678",
      confirmations: 1,
    });
    expect((await approve(request.id)).error?.message).toBe(
      "booking_request_already_decided",
    );
    expect((await decline(request.id)).error?.message).toBe(
      "booking_request_already_decided",
    );
  });

  it("never dearer nor at another time than asked", async () => {
    const { id } = await asked();
    for (const extra of [{ p_price_cents: 6501 }, { p_starts_at: at(12) }]) {
      expect((await approve(id, extra)).error?.message).toBe(
        "booking_request_terms_changed",
      );
    }
    expect((await row(id)).status).toBe("pending");
  });

  it("longer than what is free: refused, still waiting", async () => {
    const { id } = await asked();
    expect((await book(at(11))).error).toBeNull();
    expect(
      (await approve(id, { p_duration_minutes: 120 })).error,
    ).not.toBeNull();
    expect((await row(id)).status).toBe("pending");
    expect((await approve(id)).error).toBeNull();
  });

  it("no: the slot is free again, and the person is told why", async () => {
    const { id } = await asked();
    expect((await decline(id, "Complet cette semaine")).error).toBeNull();
    expect((await book()).error).toBeNull();
    expect(await claim(id)).toMatchObject([
      { kind: "declined", decline_reason: "Complet cette semaine" },
    ]);
  });

  it("only by a member of the business", async () => {
    const { id } = await asked();
    expect((await approve(id, {}, stranger)).error?.message).toBe("forbidden");
    expect((await decline(id, "", stranger)).error?.message).toBe("forbidden");
  });
});

describe("two requests side by side", () => {
  it("lengthening the first over the second is refused, both still held", async () => {
    const first = await asked();
    const second = await asked({ startsAt: at(11) });
    expect(
      (await approve(first.id, { p_duration_minutes: 90 })).error?.message,
    ).toBe("booking_request_held");
    for (const { id } of [first, second]) {
      expect((await row(id)).status).toBe("pending");
    }
    expect((await book()).error?.message).toBe("slot_unavailable");
    expect((await book(at(11))).error?.message).toBe("slot_unavailable");
  });
});

describe("unanswered", () => {
  it("frees the slot at once, is told once, and can no longer be accepted", async () => {
    const { id } = await asked();
    await lapse(id);
    expect((await approve(id)).error?.message).toBe("booking_request_expired");
    // Before the clock even passes.
    expect((await book()).error).toBeNull();
    for (let pass = 0; pass < 2; pass += 1) {
      const { error } = await bookingClient().rpc("booking_request_expire");
      expect(error).toBeNull();
    }
    expect((await row(id)).status).toBe("expired");
    const notices = await claim(id);
    expect(notices).toMatchObject([{ kind: "expired" }]);
    expect(await claim(id)).toHaveLength(0);
  });
});

describe("e-mails", () => {
  it("are claimed once, retried when not done, and settled by their claimer", async () => {
    const { id } = await asked();
    const claimed = await claim(id);
    expect(claimed.map((n) => n.kind).sort()).toEqual([
      "received",
      "to_answer",
    ]);
    expect(claimed.find((n) => n.kind === "to_answer")!.email).toBe(
      owner.email,
    );
    const settle = (n: (typeof claimed)[number], done: boolean) =>
      bookingClient().rpc("booking_request_settle_notice", {
        p_request_id: id,
        p_kind: n.kind,
        p_claimed_at: n.claimed_at,
        p_done: done,
      });
    expect((await settle(claimed[0]!, true)).data).toBe(true);
    expect((await settle(claimed[1]!, false)).data).toBe(true);
    const again = await claim(id);
    expect(again.map((n) => n.kind)).toEqual([claimed[1]!.kind]);
    expect((await settle(claimed[1]!, true)).data).toBe(false);
  });
});

describe("home visit", () => {
  it("keeps the address while it waits, then on the appointment only", async () => {
    await db.query(
      "insert into public.business_travel_settings (business_id, enabled) values ($1, true)",
      [pro.id],
    );
    await db.query(
      "update public.services set is_mobile = true where id = $1",
      [onRequest],
    );
    try {
      expect((await ask()).error?.message).toBe("travel_address_required");
      const travel = {
        address: "1 rue de Test",
        postalCode: "75011",
        city: "Paris",
      };
      const yes = await asked({ travel });
      const no = await asked({ travel, startsAt: at(14) });
      expect((await row(yes.id)).travel).toMatchObject(travel);
      const { data } = await approve(yes.id);
      const { rows } = await db.query(
        "select service_address, service_postal_code from public.appointments where id = $1",
        [(data as { appointment_id: string }).appointment_id],
      );
      expect(rows[0]).toEqual({
        service_address: "1 rue de Test",
        service_postal_code: "75011",
      });
      await decline(no.id);
      expect((await row(yes.id)).travel).toBeNull();
      expect((await row(no.id)).travel).toBeNull();
    } finally {
      await db.query(
        "update public.services set is_mobile = false where id = $1",
        [onRequest],
      );
      await db.query(
        "delete from public.business_travel_settings where business_id = $1",
        [pro.id],
      );
    }
  });
});

describe("the travel fee", () => {
  it.each([
    [500, 1500],
    [1500, 500],
    [0, 1500],
  ])(
    "is the one announced: %i asked, %i when accepted",
    async (announced, later) => {
      const fee = (cents: number) =>
        db.query(
          `insert into public.business_travel_settings (business_id, enabled, travel_fee_cents)
           values ($1, true, $2)
           on conflict (business_id) do update set travel_fee_cents = excluded.travel_fee_cents`,
          [pro.id, cents],
        );
      await db.query(
        "update public.services set is_mobile = true where id = $1",
        [onRequest],
      );
      try {
        await fee(announced);
        const { id } = await asked({
          travel: {
            address: "1 rue de Test",
            postalCode: "75011",
            feeCents: 1,
          },
        });
        await fee(later);
        const { data, error } = await approve(id);
        expect(error).toBeNull();
        const { rows } = await db.query(
          "select price_cents_snapshot, travel_fee_cents_snapshot from public.appointments where id = $1",
          [(data as { appointment_id: string }).appointment_id],
        );
        expect(rows[0]).toEqual({
          price_cents_snapshot: 6500,
          travel_fee_cents_snapshot: announced,
        });
      } finally {
        await db.query(
          "update public.services set is_mobile = false where id = $1",
          [onRequest],
        );
        await db.query(
          "delete from public.business_travel_settings where business_id = $1",
          [pro.id],
        );
      }
    },
  );
});

describe("around it", () => {
  it("the public catalogue says it, and a copy of the service keeps it", async () => {
    const { data } = await anonClient().rpc("get_public_catalog", {
      p_slug: pro.slug,
    });
    const services = (
      data as { groups: { services: Record<string, unknown>[] }[] }
    ).groups.flatMap((group) => group.services);
    expect(services.find((s) => s.id === onRequest)).toMatchObject({
      requiresApproval: true,
      photoPrompt: null,
    });
    expect(services.find((s) => s.id === direct)).toMatchObject({
      requiresApproval: false,
    });

    const copy = await duplicateService(owner.client, pro.id, {
      serviceId: onRequest,
      requestId: randomUUID(),
    } as never);
    const { rows } = await db.query(
      "select requires_approval from public.services where id = $1",
      [copy.id],
    );
    expect(rows[0]).toEqual({ requires_approval: true });
  });

  it("every service at once: hers only, photo settings kept", async () => {
    const settings = async () =>
      (
        await db.query(
          `select id, requires_approval as asks, allow_photo_upload as photos, photo_prompt as prompt
           from public.services where business_id = $1 order by id`,
          [pro.id],
        )
      ).rows as { id: string; asks: boolean }[];
    await db.query(
      "update public.services set allow_photo_upload = true, photo_prompt = 'De près' where id = $1",
      [onRequest],
    );
    const before = await settings();
    try {
      await setAllServicesApproval(stranger.client, pro.id, true).catch(
        () => null,
      );
      expect(await settings()).toEqual(before);

      const catalog = await setAllServicesApproval(owner.client, pro.id, true);
      expect(JSON.stringify(catalog)).not.toContain(
        '"required":false,"photos"',
      );
      expect(await settings()).toEqual(
        before.map((service) => ({ ...service, asks: true })),
      );

      // Turned off: what already waits can still be answered.
      const { id } = await asked();
      await setAllServicesApproval(owner.client, pro.id, false);
      expect((await settings()).some((service) => service.asks)).toBe(false);
      expect((await approve(id)).error).toBeNull();
    } finally {
      await db.query(
        `update public.services set requires_approval = (id = $1), allow_photo_upload = false,
           photo_prompt = null where business_id = $2`,
        [onRequest, pro.id],
      );
    }
  });

  it("no waiting list for a service to be approved", async () => {
    await owner.client.rpc("set_waitlist_enabled", {
      p_business_id: pro.id,
      p_enabled: true,
    });
    const join = (serviceId: string) =>
      bookingClient().rpc("waitlist_create_request", {
        p_slug: pro.slug,
        p_service_id: serviceId,
        p_option_choice_ids: [],
        p_windows: [
          { localDate: dateInDays(6), startMinute: 600, endMinute: 660 },
        ],
        p_any_time: false,
        p_first_name: "Noé",
        p_email: `noe-${randomUUID()}@example.test`,
        p_request_id: randomUUID(),
        p_client_ip: randomIp(),
        p_confirm_token_hash: randomUUID().replaceAll("-", "").repeat(2),
      } as never);
    expect((await join(direct)).error?.message).toBeUndefined();
    expect((await join(onRequest)).error?.message).toBe("waitlist_unavailable");
  });
});
