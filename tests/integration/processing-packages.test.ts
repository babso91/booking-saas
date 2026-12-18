import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { createPublicBooking } from "@/features/appointments/data/public-booking";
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
  randomIp,
  setWeeklyHours,
} from "./support/fixtures";

async function setup() {
  const { client, userId } = await createProfessional("packs");
  const { id, slug } = await createBusiness(userId, {
    timezone: "UTC",
    settings: { slot_interval_minutes: 15, buffer_minutes: 15 },
  });
  await setWeeklyHours(id, everyDay(["08:00", "18:00"]));
  const long = await createService(id, {
    name: "Couleur",
    durationMinutes: 90,
  });
  const short = await createService(id, { name: "Coupe", durationMinutes: 30 });
  const customer = await createClientRecord(id, randomUUID() + "@test.local");
  const day = dateInDays(7);
  const time = (hhmm: string) => day + "T" + hhmm + ":00Z";
  const args = { p_business_id: id, p_service_id: long };
  const phases = { applicationMin: 15, processingMin: 60, finishMin: 15 };
  const configure = () =>
    client
      .rpc("service_processing", { ...args, p_phases: phases })
      .throwOnError();
  const slots = async () =>
    (
      await anonClient()
        .rpc("get_available_slots", {
          p_date: day,
          p_service_id: short,
          p_slug: slug,
        })
        .throwOnError()
    ).data?.map((s) => new Date(s.starts_at).toISOString().slice(11, 16));
  const reserve = (serviceId: string, t: string) =>
    createPublicBooking(
      bookingClient(),
      {
        requestId: randomUUID(),
        serviceId,
        slug,
        firstName: "Lou",
        email: randomUUID() + "@test.local",
        startsAt: time(t),
        optionChoiceIds: [],
      },
      randomIp(),
    );
  const issuance = {
    ...args,
    p_service_id: short,
    p_client_id: customer,
    p_request_id: randomUUID(),
    p_title: "Forfait",
    p_sessions: 1,
  };
  const issue = async () =>
    (await client.rpc("package_issue", issuance).throwOnError()).data!;
  const book = (pkg: string, t: string, key = randomUUID()) =>
    client.rpc("package_book", {
      p_business_id: id,
      p_package_id: pkg,
      p_starts_at: time(t),
      p_request_id: key,
    });
  const list = async () =>
    (
      await client
        .rpc("package_list", { p_business_id: id, p_client_id: customer })
        .throwOnError()
    ).data;
  const cancel = (appointmentId: string) =>
    client
      .rpc("agenda_set_appointment_status", {
        p_business_id: id,
        p_appointment_id: appointmentId,
        p_expected_version: 1,
        p_status: "cancelled",
      })
      .throwOnError();
  return {
    client,
    id,
    long,
    short,
    args,
    phases,
    configure,
    slots,
    reserve,
    issuance,
    issue,
    book,
    list,
    cancel,
  };
}
it("opens only the free gap and includes the inserted service's buffer", async () => {
  const x = await setup();
  await x.configure();
  await x.reserve(x.long, "10:00");
  const free = await x.slots();
  expect(free).toEqual(expect.arrayContaining(["10:15", "10:30", "11:45"]));
  for (const hour of ["10:00", "10:45", "11:15", "11:30"])
    expect(free).not.toContain(hour);
  await x.client
    .rpc("service_processing", { ...x.args, p_phases: { enabled: false } })
    .throwOnError();
  await x.reserve(x.short, "10:30");
  expect(await x.slots()).not.toContain("10:15");
  await expect(x.reserve(x.short, "11:15")).rejects.toMatchObject({
    code: "slot_unavailable",
  });
});
it("keeps existing work continuous and rejects a different sum and foreign access", async () => {
  const x = await setup();
  await x.reserve(x.long, "10:00");
  const invalid = await x.client.rpc("service_processing", {
    ...x.args,
    p_phases: { ...x.phases, processingMin: 55 },
  });
  expect(invalid.error?.code).toBe("22023");
  await x.configure();
  expect(await x.slots()).not.toContain("10:15");
  const other = await createProfessional("denied");
  expect(
    (await other.client.rpc("service_processing", x.args)).error?.code,
  ).toBe("42501");
  expect(
    (await other.client.rpc("package_issue", x.issuance)).error?.code,
  ).toBe("42501");
  expect(
    (
      await other.client.rpc("package_list", {
        p_business_id: x.id,
        p_client_id: x.issuance.p_client_id,
      })
    ).error?.code,
  ).toBe("42501");
  expect(
    (await anonClient().rpc("package_issue", x.issuance)).error,
  ).toBeTruthy();
});
it("serializes the last session and credits just once on timely cancellation", async () => {
  const x = await setup();
  const pkg = await x.issue();
  expect(await x.issue()).toBe(pkg);
  expect(
    (await x.client.rpc("package_issue", { ...x.issuance, p_sessions: 2 }))
      .error?.message,
  ).toContain("idempotency_conflict");
  const times = ["09:00", "12:00"],
    keys = [randomUUID(), randomUUID()];
  const results = await Promise.all(
    times.map((time, i) => x.book(pkg, time, keys[i])),
  );
  const index = results.findIndex((r) => !r.error);
  expect(index).toBeGreaterThanOrEqual(0);
  expect(results[1 - index]?.error?.message).toContain("package_exhausted");
  const replay = await x.book(pkg, times[index]!, keys[index]);
  expect(replay.data).toMatchObject({ remaining: 0, replayed: true });
  expect((await x.book(pkg, "15:00", keys[index])).error?.message).toContain(
    "idempotency_conflict",
  );
  await x.cancel((replay.data as { appointmentId: string }).appointmentId);
  expect(await x.list()).toMatchObject([{ remaining: 1 }]);
  expect((await x.book(pkg, times[index]!, keys[index])).data).toMatchObject({
    remaining: 1,
    replayed: true,
  });
  expect((await x.book(pkg, "14:00")).data).toMatchObject({ remaining: 0 });
});
it("rolls a refused slot back and uses the original cancellation deadline", async () => {
  const x = await setup();
  await db.query(
    "update public.business_settings set cancellation_lead_minutes=14400 where business_id=$1",
    [x.id],
  );
  const pkg = await x.issue();
  await x.reserve(x.short, "09:00");
  expect((await x.book(pkg, "09:00")).error).toBeTruthy();
  expect(await x.list()).toMatchObject([{ remaining: 1 }]);
  const { data } = await x.book(pkg, "11:00").throwOnError();
  await db.query(
    "update public.business_settings set cancellation_lead_minutes=0 where business_id=$1",
    [x.id],
  );
  await x.cancel((data as { appointmentId: string }).appointmentId);
  expect(await x.list()).toMatchObject([{ remaining: 0 }]);
});
