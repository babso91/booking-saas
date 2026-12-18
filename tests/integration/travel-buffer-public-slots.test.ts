import { randomUUID } from "node:crypto";

import { beforeAll, describe, expect, it } from "vitest";

import {
  anonClient,
  bookingClient,
  createBusiness,
  createClientRecord,
  createProfessional,
  createService,
  dateInDays,
  db,
  everyDay,
  insertAppointment,
  randomIp,
  setWeeklyHours,
  type TestBusiness,
} from "./support/fixtures";

// Home visit mode (#186): a mobile service keeps the pro's travel time after
// it in public slots and at booking, never less than the usual buffer; the
// public travel config lists the services done at home (mobile_service_ids).

const DATE = dateInDays(18);
let pro: TestBusiness;
let mobile: string;
let salon: string;

type Slot = { startsAt: string; localStartsAt: string };

async function slots(serviceId: string): Promise<Slot[]> {
  const { data, error } = await anonClient().rpc("get_public_availability", {
    p_slug: pro.slug,
    p_service_id: serviceId,
    p_date: DATE,
  });
  expect(error).toBeNull();
  return (data as { slots: Slot[] }).slots;
}
const times = (list: Slot[]) => list.map((s) => s.localStartsAt.slice(11, 16));

async function travelMode(enabled: boolean, minutes = 30) {
  await db.query(
    `insert into public.business_travel_settings (business_id, enabled, travel_buffer_minutes)
     values ($1, $2, $3)
     on conflict (business_id) do update set enabled = excluded.enabled,
       travel_buffer_minutes = excluded.travel_buffer_minutes`,
    [pro.id, enabled, minutes],
  );
}

beforeAll(async () => {
  const owner = await createProfessional("travel-buffer-owner");
  pro = await createBusiness(owner.userId, {
    settings: { slot_interval_minutes: 30, buffer_minutes: 0 },
  });
  await setWeeklyHours(pro.id, everyDay(["09:00", "13:00"]));
  mobile = await createService(pro.id, {
    name: "Coupe à domicile",
    durationMinutes: 60,
  });
  salon = await createService(pro.id, {
    name: "Coupe au salon",
    durationMinutes: 60,
  });
  await db.query("update public.services set is_mobile = true where id = $1", [
    mobile,
  ]);
  // Someone is booked at 11:00 for a salon service.
  const client = await createClientRecord(
    pro.id,
    `voisine-${randomUUID()}@example.test`,
  );
  await insertAppointment({
    businessId: pro.id,
    clientId: client,
    serviceId: salon,
    startsAt: `${DATE}T11:00:00+01:00`,
    endsAt: `${DATE}T12:00:00+01:00`,
  });
});

describe("travel time in public slots", () => {
  it("the travel config lists the services done at home, only when the mode is on", async () => {
    const config = async () => {
      const { data, error } = await anonClient().rpc(
        "get_public_travel_config",
        {
          p_slug: pro.slug,
        },
      );
      expect(error).toBeNull();
      return data as { mobile_service_ids: string[] };
    };
    await travelMode(false);
    expect((await config()).mobile_service_ids).toEqual([]);
    await travelMode(true, 30);
    expect((await config()).mobile_service_ids).toEqual([mobile]);
  });

  it("mode off: a mobile service books like any other", async () => {
    await travelMode(false);
    expect(times(await slots(mobile))).toContain("10:00");
  });

  it("mode on: no mobile slot whose travel time runs into the next visit", async () => {
    await travelMode(true, 30);
    expect(times(await slots(mobile))).not.toContain("10:00");
    expect(times(await slots(mobile))).toContain("09:30");
    // A salon service is not affected.
    expect(times(await slots(salon))).toContain("10:00");
  });

  it("the booking keeps the travel time, so the next slot starts after it", async () => {
    await travelMode(true, 30);
    const nine = (await slots(mobile)).find((s) =>
      s.localStartsAt.endsWith("09:00"),
    );
    expect(nine).toBeDefined();
    const { error } = await bookingClient().rpc("create_public_booking", {
      p_slug: pro.slug,
      p_service_id: mobile,
      p_starts_at: nine!.startsAt,
      p_first_name: "Inès",
      p_email: `ines-${randomUUID()}@example.test`,
      p_request_id: randomUUID(),
      p_client_ip: randomIp(),
    });
    expect(error).toBeNull();
    const { rows } = await db.query<{ buffer_minutes_snapshot: number }>(
      "select buffer_minutes_snapshot from public.appointments where service_id = $1 and starts_at = $2",
      [mobile, nine!.startsAt],
    );
    expect(rows[0]!.buffer_minutes_snapshot).toBe(30);
    // 09:00–10:00 plus 30 min on the road: a salon visit at 10:00 no longer fits.
    expect(times(await slots(salon))).not.toContain("10:00");
  });

  it("never less than the usual buffer", async () => {
    await db.query(
      "update public.business_settings set buffer_minutes = 45 where business_id = $1",
      [pro.id],
    );
    await travelMode(true, 15);
    const { rows } = await db.query<{ v: number }>(
      "select private.travel_buffer_minutes($1, $2, 45) as v",
      [pro.id, mobile],
    );
    expect(rows[0]!.v).toBe(45);
    await db.query(
      "update public.business_settings set buffer_minutes = 0 where business_id = $1",
      [pro.id],
    );
  });
});
