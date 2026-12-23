import { randomUUID } from "node:crypto";

import { expect, it } from "vitest";

import { zonedLocalToUtc } from "@/lib/time/zoned";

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
} from "../integration/support/fixtures";
import { migrateUp, resetTo } from "./support";

const STAGE_NOTIFICATIONS = "20261130193000";
const FIX = "20261130223000";
const FUNCTION = "private.record_pro_booking_notification()";

async function triggerDefinition() {
  const { rows } = await db.query<{ definition: string }>(
    "select pg_get_functiondef($1::regprocedure) as definition",
    [FUNCTION],
  );
  return rows[0]!.definition;
}

async function triggerMetadata() {
  const { rows } = await db.query(
    `select p.oid::text, p.proowner::text, p.proacl::text, p.prosecdef, p.proconfig,
            t.oid::text as trigger_oid, t.tgfoid::text as trigger_function,
            t.tgenabled as trigger_enabled,
            has_function_privilege('anon', p.oid, 'execute') as anon_execute,
            has_function_privilege('authenticated', p.oid, 'execute') as authenticated_execute,
            exists (
              select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
              where a.grantee = 0 and a.privilege_type = 'EXECUTE'
            ) as public_execute
     from pg_proc p
     join pg_trigger t on t.tgfoid = p.oid
     where p.oid = $1::regprocedure
       and t.tgrelid = 'public.appointments'::regclass
       and t.tgname = 'appointments_record_pro_booking_notification'`,
    [FUNCTION],
  );
  expect(rows).toHaveLength(1);
  return rows[0]!;
}

it("upgrades the live notification schema without changing existing bookings, read state or trigger privileges", async () => {
  resetTo(STAGE_NOTIFICATIONS);

  const owner = await createProfessional("upgrade-pro-notifications");
  const business = await createBusiness(owner.userId);
  const serviceId = await createService(business.id, { durationMinutes: 45 });
  await setWeeklyHours(business.id, everyDay(["09:00", "18:00"]));
  // The database function, not the app code: the app only calls functions of
  // the latest schema, and this one exists on both sides of the upgrade.
  const book = async (time: string, email: string) => {
    const { data, error } = await bookingClient().rpc("create_public_booking", {
      p_slug: business.slug,
      p_service_id: serviceId,
      p_starts_at: zonedLocalToUtc(
        `${dateInDays(21)}T${time}`,
        business.timezone,
      ).toISOString(),
      p_first_name: "Cliente",
      p_email: email,
      p_request_id: randomUUID(),
      p_client_ip: randomIp(),
      p_option_choice_ids: [],
    });
    if (error) throw error;
    const [row] = data;
    return { appointmentId: row!.appointment_id, status: row!.status };
  };

  const originalBooking = await book("10:00", "before-upgrade@example.test");
  const unreadBooking = await book("11:00", "unread-upgrade@example.test");
  const markRead = await db.query(
    `update public.pro_booking_notifications
     set read_at = '2026-11-30T12:00:00Z' where appointment_id = $1`,
    [originalBooking.appointmentId],
  );
  expect(markRead.rowCount).toBe(1);
  const notifications = () =>
    db.query(
      `select n.appointment_id, n.membership_id, n.read_at, n.created_at,
              a.client_id, a.starts_at, a.status
       from public.pro_booking_notifications n
       join public.appointments a on a.id = n.appointment_id
       where a.business_id = $1
       order by a.starts_at, n.membership_id`,
      [business.id],
    );
  const before = (await notifications()).rows;
  expect(before).toMatchObject([
    {
      appointment_id: originalBooking.appointmentId,
      read_at: new Date("2026-11-30T12:00:00Z"),
      status: "confirmed",
    },
    { appointment_id: unreadBooking.appointmentId, read_at: null },
  ]);
  const triggerBefore = await triggerMetadata();
  const definitionBefore = await triggerDefinition();
  expect(triggerBefore).toMatchObject({
    prosecdef: true,
    trigger_enabled: "O",
    anon_execute: false,
    authenticated_execute: false,
    public_execute: false,
  });

  migrateUp();

  const applied = await db.query(
    "select version from supabase_migrations.schema_migrations where version in ($1, $2) order by version",
    [STAGE_NOTIFICATIONS, FIX],
  );
  expect(applied.rows).toEqual([
    { version: STAGE_NOTIFICATIONS },
    { version: FIX },
  ]);
  expect(await triggerMetadata()).toEqual(triggerBefore);
  expect(await triggerDefinition()).not.toBe(definitionBefore);
  expect((await notifications()).rows).toEqual(before);

  const fresh = await book("12:00", "after-upgrade@example.test");
  expect(fresh.status).toBe("confirmed");
  expect((await notifications()).rows).toMatchObject([
    before[0]!,
    before[1]!,
    {
      appointment_id: fresh.appointmentId,
      membership_id: before[0]!.membership_id,
      read_at: null,
      status: "confirmed",
    },
  ]);
});
