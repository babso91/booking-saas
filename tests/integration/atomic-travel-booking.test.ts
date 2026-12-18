import { randomUUID } from "node:crypto";

import { beforeAll, describe, expect, it } from "vitest";

import {
  bookingClient,
  createBusiness,
  createProfessional,
  createService,
  dateInDays,
  db,
  everyDay,
  randomIp,
  setWeeklyHours,
  type TestBusiness,
} from "./support/fixtures";

// A home visit's address and travel fee are written with the appointment, in
// one transaction (create_public_booking_with_travel): a failure leaves no
// appointment without its address, and a stray address never lands on an
// in-studio appointment.

const DATE = dateInDays(20);
let pro: TestBusiness;
let mobile: string;
let salon: string;
let hour = 9;

const home = {
  p_service_address: "12 rue des Lilas",
  p_service_postal_code: "75011",
  p_service_city: "Paris",
  p_access_notes: "Code 1234",
};

function book(serviceId: string, extra: object = {}, requestId = randomUUID()) {
  const startsAt = `${DATE}T${String(hour++).padStart(2, "0")}:00:00+01:00`;
  return bookingClient().rpc("create_public_booking_with_travel", {
    p_slug: pro.slug,
    p_service_id: serviceId,
    p_starts_at: startsAt,
    p_first_name: "Inès",
    p_email: `ines-${requestId}@example.test`,
    p_request_id: requestId,
    p_client_ip: randomIp(),
    ...extra,
  });
}

async function appointment(id: string) {
  const { rows } = await db.query<{
    service_address: string | null;
    access_notes: string | null;
    travel_fee_cents_snapshot: number | null;
  }>(
    "select service_address, access_notes, travel_fee_cents_snapshot from public.appointments where id = $1",
    [id],
  );
  return rows[0];
}

async function countAppointments() {
  const { rows } = await db.query<{ n: number }>(
    "select count(*)::int as n from public.appointments where business_id = $1",
    [pro.id],
  );
  return rows[0]!.n;
}

beforeAll(async () => {
  const owner = await createProfessional("atomic-travel-owner");
  pro = await createBusiness(owner.userId, {
    settings: { slot_interval_minutes: 60, buffer_minutes: 0 },
  });
  await setWeeklyHours(pro.id, everyDay(["08:00", "20:00"]));
  mobile = await createService(pro.id, {
    name: "À domicile",
    durationMinutes: 60,
  });
  salon = await createService(pro.id, {
    name: "Au salon",
    durationMinutes: 60,
  });
  await db.query("update public.services set is_mobile = true where id = $1", [
    mobile,
  ]);
  await db.query(
    `insert into public.business_travel_settings (business_id, enabled, travel_fee_cents)
     values ($1, true, 1000)`,
    [pro.id],
  );
});

describe("a home visit is booked with its address, or not at all", () => {
  it("writes the address, notes and travel fee with the appointment", async () => {
    const { data, error } = await book(mobile, home);
    expect(error).toBeNull();
    expect(await appointment(data![0]!.appointment_id)).toEqual({
      service_address: "12 rue des Lilas",
      access_notes: "Code 1234",
      travel_fee_cents_snapshot: 1000,
    });
  });

  it("refuses a home visit without an address, and books nothing", async () => {
    const before = await countAppointments();
    const { error } = await book(mobile);
    expect(error).toMatchObject({
      message: "travel_address_required",
      hint: "travel",
    });
    expect(await countAppointments()).toBe(before);
  });

  it("an address the database refuses leaves no appointment behind", async () => {
    const before = await countAppointments();
    const { error } = await book(mobile, {
      ...home,
      p_service_postal_code: "75",
    });
    expect(error).toMatchObject({
      message: "invalid_service_postal_code",
      hint: "travel",
    });
    expect(await countAppointments()).toBe(before);
  });

  it("ignores a stray address on an in-studio service", async () => {
    const { data, error } = await book(salon, home);
    expect(error).toBeNull();
    expect(
      (await appointment(data![0]!.appointment_id))?.service_address,
    ).toBeNull();
  });

  it("a retry adds a missing address and never overwrites one", async () => {
    const requestId = randomUUID();
    const first = await book(mobile, home, requestId);
    expect(first.error).toBeNull();
    const id = first.data![0]!.appointment_id;
    await db.query(
      "update public.appointments set service_address = null where id = $1",
      [id],
    );
    hour--; // same request, same slot
    const again = await book(
      mobile,
      { ...home, p_service_address: "1 autre rue" },
      requestId,
    );
    expect(again.error).toBeNull();
    expect(again.data![0]!.replayed).toBe(true);
    expect((await appointment(id))?.service_address).toBe("1 autre rue");
    hour--;
    await book(
      mobile,
      { ...home, p_service_address: "2 encore ailleurs" },
      requestId,
    );
    expect((await appointment(id))?.service_address).toBe("1 autre rue");
  });
});
