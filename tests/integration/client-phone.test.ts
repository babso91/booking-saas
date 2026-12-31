import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it } from "vitest";

import { getPublicBusiness } from "@/features/businesses/data/public-business";
import {
  getClientPhoneSuggestion,
  resolveClientPhoneSuggestion,
} from "@/features/crm/data/phone-suggestion";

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

let owner: Professional;
let pro: TestBusiness;
let service: string;
let hour: number;

beforeEach(async () => {
  hour = 8;
  owner = await createProfessional("client-phone");
  pro = await createBusiness(owner.userId, {
    settings: { slot_interval_minutes: 60, buffer_minutes: 0 },
  });
  await setWeeklyHours(pro.id, everyDay(["08:00", "23:00"]));
  service = await createService(pro.id, { durationMinutes: 60 });
});

const slot = () =>
  `${dateInDays(21)}T${String(hour++).padStart(2, "0")}:00:00Z`;
const required = (on: boolean) =>
  db.query(
    "update public.business_settings set require_client_phone = $2 where business_id = $1",
    [pro.id, on],
  );

function book(phone?: string, over: object = {}) {
  return bookingClient().rpc("create_public_booking", {
    p_slug: pro.slug,
    p_service_id: service,
    p_starts_at: slot(),
    p_first_name: "Inès",
    p_email: "ines@example.test",
    p_request_id: randomUUID(),
    p_client_ip: randomIp(),
    p_phone: phone,
    ...over,
  });
}

const booked = async (phone?: string) => {
  const { data, error } = await book(phone);
  expect(error).toBeNull();
  return (data as { appointment_id: string }[])[0]!.appointment_id;
};

const card = async () =>
  (
    await db.query<{ id: string; phone: string | null; version: number }>(
      "select id, phone, version from public.clients where business_id = $1",
      [pro.id],
    )
  ).rows[0]!;

const suggestion = async () =>
  getClientPhoneSuggestion(
    owner.client,
    { businessId: pro.id },
    (await card()).id,
  );

async function resolve(accept: boolean, sourceId?: string, version?: number) {
  const c = await card();
  return resolveClientPhoneSuggestion(
    owner.client,
    { businessId: pro.id },
    {
      clientId: c.id,
      sourceId: sourceId ?? (await suggestion())!.sourceId,
      expectedVersion: version ?? c.version,
    },
    accept,
  );
}

const refusal = { code: "22023", message: "phone_required", hint: "phone" };

describe("a phone number required online", () => {
  it("is off by default, then refused without one, on both public ways in", async () => {
    expect(await getPublicBusiness(anonClient(), pro.slug)).toMatchObject({
      requireClientPhone: false,
    });
    const requestId = randomUUID();
    const first = { p_request_id: requestId, p_starts_at: slot() };
    expect((await book(undefined, first)).error).toBeNull();

    await required(true);
    expect(await getPublicBusiness(anonClient(), pro.slug)).toMatchObject({
      requireClientPhone: true,
    });
    // Already booked: replayed, not refused.
    expect((await book(undefined, first)).error).toBeNull();
    expect((await book()).error).toMatchObject(refusal);
    expect((await book("  ")).error).toMatchObject(refusal);
    expect((await book("06 12 34 56 78")).error).toBeNull();

    await db.query(
      "update public.services set requires_approval = true where id = $1",
      [service],
    );
    const request = (phone?: string) =>
      bookingClient().rpc("create_booking_request", {
        p_booking: {
          slug: pro.slug,
          serviceId: service,
          startsAt: slot(),
          firstName: "Inès",
          email: "ines@example.test",
          requestId: randomUUID(),
          phone: phone ?? null,
        },
        p_brief: "",
        p_photos: [],
        p_client_ip: randomIp(),
      });
    expect((await request()).error).toMatchObject(refusal);
    expect((await request("0612345678")).error).toBeNull();
  });

  it("leaves the professional's own appointments free", async () => {
    await booked();
    await required(true);
    const { id } = await card();
    await expect(
      db.query(
        `insert into public.appointments (business_id, client_id, service_id, starts_at, ends_at,
           duration_minutes_snapshot, buffer_minutes_snapshot, price_cents_snapshot, currency,
           service_name_snapshot, created_by)
         select $1, $2, $3, $4::timestamptz, $4::timestamptz + interval '1 hour', 60, 0, 6500, 'EUR', 'x', $5`,
        [pro.id, id, service, slot(), owner.userId],
      ),
    ).resolves.toBeDefined();
  });
});

describe("another number given online", () => {
  it("is proposed, never written; the same number written otherwise is not", async () => {
    await booked("06 12 34 56 78");
    expect(await suggestion()).toBeNull();
    await booked("+33 6 12 34 56 78");
    expect(await suggestion()).toBeNull();
    const id = await booked("07 00 00 00 01");
    expect(await suggestion()).toMatchObject({
      phone: "07 00 00 00 01",
      source: "appointment",
      sourceId: id,
    });
    expect((await card()).phone).toBe("06 12 34 56 78");
  });

  it("is added on her word, under the record's version and the proposal shown", async () => {
    await booked();
    const old = await booked("0700000001");
    const { version } = await card();
    await booked("0700000002");
    await expect(resolve(true, old)).rejects.toMatchObject({
      code: "phone_suggestion_stale",
    });
    await expect(resolve(true, undefined, version + 5)).rejects.toMatchObject({
      code: "stale_client",
    });
    await resolve(true);
    expect(await card()).toMatchObject({
      phone: "0700000002",
      version: version + 1,
    });
    expect(await suggestion()).toBeNull();
  });

  it("once ignored, the same number never comes back; another one does", async () => {
    await booked("0612345678");
    await booked("0700000001");
    await resolve(false);
    expect((await card()).phone).toBe("0612345678");
    expect(await suggestion()).toBeNull();
    await booked("+33700000001");
    expect(await suggestion()).toBeNull();
    await booked("0700000002");
    expect((await suggestion())?.phone).toBe("0700000002");
  });

  it("is dropped when she changes the record's number herself", async () => {
    await booked("0612345678");
    await booked("0700000001");
    await db.query(
      "update public.clients set phone = '0699999999' where business_id = $1",
      [pro.id],
    );
    expect(await suggestion()).toBeNull();
    await booked("0700000001");
    expect((await suggestion())?.phone).toBe("0700000001");
  });

  it("is read from an accepted request", async () => {
    await booked("0612345678");
    await db.query(
      "update public.services set requires_approval = true where id = $1",
      [service],
    );
    const { data, error } = await bookingClient().rpc(
      "create_booking_request",
      {
        p_booking: {
          slug: pro.slug,
          serviceId: service,
          startsAt: slot(),
          firstName: "Inès",
          email: "ines@example.test",
          requestId: randomUUID(),
          phone: "0700000003",
        },
        p_brief: "",
        p_photos: [],
        p_client_ip: randomIp(),
      },
    );
    expect(error).toBeNull();
    const { id } = data as { id: string };
    expect(await suggestion()).toBeNull();
    const approved = await owner.client.rpc("approve_booking_request", {
      p_business_id: pro.id,
      p_booking_request_id: id,
    } as never);
    expect(approved.error).toBeNull();
    expect(await suggestion()).toMatchObject({
      phone: "0700000003",
      source: "request",
      sourceId: id,
    });
  });

  it("goes with her erasure, and stays inside the business", async () => {
    await booked("0612345678");
    await booked("0700000001");
    await resolve(false);
    const id = await booked("0700000002");
    const c = await card();
    const stranger = await createProfessional("client-phone-other");
    const other = await createBusiness(stranger.userId);
    await expect(
      getClientPhoneSuggestion(stranger.client, { businessId: pro.id }, c.id),
    ).rejects.toMatchObject({ code: "forbidden" });
    // Neither under the owner's business, nor through her own.
    for (const accept of [true, false]) {
      await expect(
        resolveClientPhoneSuggestion(
          stranger.client,
          { businessId: pro.id },
          { clientId: c.id, sourceId: id, expectedVersion: c.version },
          accept,
        ),
      ).rejects.toMatchObject({ code: "forbidden" });
      await expect(
        resolveClientPhoneSuggestion(
          stranger.client,
          { businessId: other.id },
          { clientId: c.id, sourceId: id, expectedVersion: c.version },
          accept,
        ),
      ).rejects.toMatchObject({ code: "client_not_found" });
    }
    expect((await card()).phone).toBe("0612345678");

    // An erasure waits for upcoming appointments.
    await db.query(
      "update public.appointments set status = 'cancelled' where business_id = $1",
      [pro.id],
    );
    const { error } = await owner.client.rpc("privacy_erase_client", {
      p_business_id: pro.id,
      p_client_id: c.id,
      p_expected_version: c.version,
    } as never);
    expect(error).toBeNull();
    expect(await suggestion()).toBeNull();
    const left = await db.query(
      "select 1 from private.client_phone_reviews where client_id = $1",
      [c.id],
    );
    expect(left.rowCount).toBe(0);
    await expect(
      resolve(true, id, (await card()).version),
    ).rejects.toBeDefined();
  });
});
