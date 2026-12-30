import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it } from "vitest";

import {
  listBusinessBookingRequests,
  purgeExpiredBookingPhotos,
} from "@/features/booking-requests/data/requests";

import {
  bookingClient,
  createBusiness,
  createClientRecord,
  createProfessional,
  createService,
  db,
  insertAppointment,
  type Professional,
  type TestBusiness,
} from "./support/fixtures";
import {
  blockingPids,
  closeTransaction,
  openTransaction,
  waitUntilBlocked,
} from "./support/transactions";

// The right to erasure covers what was added after it was written: home
// visits, booking requests and photos, imports, gift cards (20261228100000).

const BUCKET = "booking-request-photos";
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

let owner: Professional;
let business: TestBusiness;
let service: string;
let email: string;
let day = 1;

type Person = {
  client: string;
  appointment: string;
  request: string;
  path: string;
};

/** Someone with everything the erasure must reach. */
async function person(address: string, status = "pending"): Promise<Person> {
  const client = await createClientRecord(business.id, address, "Inès");
  const date = `2026-10-${String(day++).padStart(2, "0")}`;
  const appointment = await insertAppointment({
    businessId: business.id,
    clientId: client,
    serviceId: service,
    startsAt: `${date}T09:00:00Z`,
    endsAt: `${date}T10:00:00Z`,
    status: "completed",
    createdBy: owner.userId,
  });
  await db.query(
    `update public.appointments
        set service_address = '12 rue Secrète', service_postal_code = '75011',
            service_city = 'Paris', service_lat = 48.85, service_lng = 2.37,
            access_notes = 'Code 4321', travel_fee_cents_snapshot = 900
      where id = $1`,
    [appointment],
  );
  const request = randomUUID();
  await db.query(
    `insert into public.booking_requests (id, business_id, service_id, request_id, status,
       requested_starts_at, requested_duration_minutes, requested_price_cents,
       service_name_snapshot, client_first_name, client_last_name, client_email,
       client_phone, project_brief, pro_response_note, decline_reason, held, expires_at, travel)
     values ($1, $2, $3, gen_random_uuid(), $4, now(), 60, 5000, 'Pose', 'Inès',
       'Martin', $5, '0612345678', 'Mon projet', 'Bonjour Inès', 'Inès absente',
       tstzrange(now(), now() + interval '1 hour'), now() + interval '1 day',
       case when $4 = 'pending' then '{"address": "1 rue Test", "postalCode": "75011", "city": "Paris"}'::jsonb end)`,
    [request, business.id, service, status, address],
  );
  const path = `${business.id}/${request}/0.png`;
  const uploaded = await bookingClient()
    .storage.from(BUCKET)
    .upload(path, PIXEL, { contentType: "image/png" });
  expect(uploaded.error).toBeNull();
  await db.query(
    `insert into public.booking_request_photos (business_id, booking_request_id, storage_path, mime_type, size_bytes)
     values ($1, $2, $3, 'image/png', 70)`,
    [business.id, request, path],
  );
  return { client, appointment, request, path };
}

async function erase(client: string) {
  const { rows } = await db.query<{ version: number }>(
    "select version from public.clients where id = $1",
    [client],
  );
  return owner.client.rpc("privacy_erase_client", {
    p_business_id: business.id,
    p_client_id: client,
    p_expected_version: rows[0]!.version,
  });
}

const one = async (sql: string, id: string) =>
  (await db.query<Record<string, unknown>>(sql, [id])).rows[0]!;
const visitOf = (id: string) =>
  one(
    `select service_address, service_postal_code, service_city, service_lat,
            service_lng, access_notes, travel_fee_cents_snapshot
     from public.appointments where id = $1`,
    id,
  );
const requestOf = (id: string) =>
  one(
    `select status, client_first_name, client_last_name, client_email, client_phone,
            project_brief, pro_response_note, decline_reason, requested_price_cents, travel
     from public.booking_requests where id = $1`,
    id,
  );
const fileExists = async (path: string) =>
  !(await bookingClient().storage.from(BUCKET).download(path)).error;

const ERASED_VISIT = {
  service_address: null,
  service_postal_code: null,
  service_city: null,
  service_lat: null,
  service_lng: null,
  access_notes: null,
  travel_fee_cents_snapshot: 900,
};

beforeEach(async () => {
  owner = await createProfessional("erasure-complete");
  business = await createBusiness(owner.userId);
  service = await createService(business.id);
  await db.query(
    "update public.services set requires_approval = true, allow_photo_upload = true where id = $1",
    [service],
  );
  email = `ines-${randomUUID()}@client.test`;
});

describe("erasing a customer reaches what was added since", () => {
  it("home visits, booking requests and photos; another customer keeps everything", async () => {
    const ines = await person(email);
    const other = await person(`lou-${randomUUID()}@client.test`);
    const [visitBefore, requestBefore] = [
      await visitOf(other.appointment),
      await requestOf(other.request),
    ];

    expect((await erase(ines.client)).data).toMatchObject({ erased: true });

    expect(await visitOf(ines.appointment)).toEqual(ERASED_VISIT);
    expect(await requestOf(ines.request)).toEqual({
      status: "expired",
      client_first_name: "Personne effacée",
      client_last_name: null,
      client_email: "adresse-effacee",
      client_phone: null,
      project_brief: null,
      pro_response_note: null,
      decline_reason: null,
      requested_price_cents: 5000,
      travel: null,
    });
    // Hidden at once, before its file is deleted.
    const listed = await listBusinessBookingRequests(
      owner.client,
      null,
      business.id,
    );
    expect(
      Object.fromEntries(listed.map((r) => [r.id, r.photos.length])),
    ).toEqual({ [ines.request]: 0, [other.request]: 1 });

    expect(await fileExists(ines.path)).toBe(true);
    await purgeExpiredBookingPhotos(bookingClient());
    expect(await fileExists(ines.path)).toBe(false);
    const left = await db.query(
      "select booking_request_id from public.booking_request_photos where business_id = $1",
      [business.id],
    );
    expect(left.rows).toEqual([{ booking_request_id: other.request }]);

    expect(await fileExists(other.path)).toBe(true);
    expect(await visitOf(other.appointment)).toEqual(visitBefore);
    expect(await requestOf(other.request)).toEqual(requestBefore);
  });

  it("finds a request by its appointment, keeps its outcome, and one closed cannot be approved", async () => {
    const approved = await person(email, "approved");
    await db.query(
      "update public.booking_requests set client_email = 'autre@client.test', appointment_id = $2 where id = $1",
      [approved.request, approved.appointment],
    );
    const pendingEmail = `zoe-${randomUUID()}@client.test`;
    const pending = await person(pendingEmail);
    expect((await erase(approved.client)).error).toBeNull();
    expect((await erase(pending.client)).error).toBeNull();
    expect(await requestOf(approved.request)).toMatchObject({
      status: "approved",
      client_email: "adresse-effacee",
    });
    const late = await owner.client.rpc("approve_booking_request", {
      p_business_id: business.id,
      p_booking_request_id: pending.request,
    });
    expect(late.error).not.toBeNull();
  });

  it("imports, gift cards received and emails handled", async () => {
    const { client, appointment } = await person(email);
    const { rows } = await db.query<{ id: string }>(
      `insert into public.crm_import_jobs (business_id, file_name, mapping_version)
       values ($1, 'clientes.csv', 'mapping-v1') returning id`,
      [business.id],
    );
    await db.query(
      `insert into public.crm_import_rows (job_id, business_id, row_number, row_digest, first_name, last_name, email, phone, tags, display_name, state, imported_client_id)
       values ($1, $2, 2, 'digest-ines', 'Inès', 'Martin', 'ancienne@client.test', '0612345678', 'vip', 'Inès Martin', 'create', $3),
              ($1, $2, 3, 'digest-ines-2', 'Inès', null, $4, null, null, 'Inès', 'create', null),
              ($1, $2, 4, 'digest-lou', 'Lou', null, 'lou@client.test', null, null, 'Lou', 'create', null)`,
      [rows[0]!.id, business.id, client, email],
    );
    const code = `HIG-${randomUUID().slice(0, 4).toUpperCase()}-ABCD`;
    await db.query(
      `insert into public.gift_cards (business_id, code, initial_amount_cents, remaining_amount_cents, buyer_name, recipient_name, recipient_email, personal_message, expires_at)
       values ($1, $2, 5000, 3000, 'Paul', 'Inès', $3, 'Joyeux anniversaire Inès', now() + interval '1 year')`,
      [business.id, code, email],
    );
    await db.query(
      `insert into public.email_events (business_id, client_id, appointment_id, type, recipient_email, dedupe_key, status, payload)
       values ($1, $2, $3, 'booking_confirmation', $4, $5, 'sent', '{"client_first_name":"Inès","service_name":"Pose"}')`,
      [business.id, client, appointment, email, `erasure-${randomUUID()}`],
    );

    expect((await erase(client)).error).toBeNull();

    const imported = await db.query(
      `select first_name, last_name, email, phone, tags, display_name, state, reason
       from public.crm_import_rows where business_id = $1 order by row_number`,
      [business.id],
    );
    const blank = {
      first_name: null,
      last_name: null,
      email: null,
      phone: null,
      tags: null,
      display_name: "Personne effacée",
    };
    expect(imported.rows).toMatchObject([
      { ...blank, state: "create", reason: null },
      { ...blank, state: "invalid", reason: "missing_contact" },
      { first_name: "Lou", email: "lou@client.test", state: "create" },
    ]);
    expect(
      await one(
        `select code, remaining_amount_cents, status, recipient_name, recipient_email, personal_message
         from public.gift_cards where business_id = $1`,
        business.id,
      ),
    ).toEqual({
      code,
      remaining_amount_cents: 3000,
      status: "active",
      recipient_name: "Personne effacée",
      recipient_email: null,
      personal_message: null,
    });
    const emails = await db.query<{ payload: Record<string, string> }>(
      "select payload from public.email_events where client_id = $1 and payload ? 'client_first_name'",
      [client],
    );
    expect(emails.rows.map((row) => row.payload)).toEqual([
      { client_first_name: "Personne effacée", service_name: "Pose" },
    ]);
  });

  it("a former address taken over by another customer never reaches her data", async () => {
    const ines = await person(email);
    const moved = `ines-new-${randomUUID()}@client.test`;
    await db.query("update public.clients set email = $2 where id = $1", [
      ines.client,
      moved,
    ]);
    const lou = await person(email, "approved");
    const waiting = await person(`tmp-${randomUUID()}@client.test`);
    await db.query(
      "update public.booking_requests set appointment_id = $2 where id = $1",
      [lou.request, lou.appointment],
    );
    await db.query(
      "update public.booking_requests set client_email = $2 where id = $1",
      [waiting.request, email],
    );
    const { rows } = await db.query<{ id: string }>(
      `insert into public.crm_import_jobs (business_id, file_name, mapping_version)
       values ($1, 'clientes.csv', 'mapping-v1') returning id`,
      [business.id],
    );
    await db.query(
      `insert into public.crm_import_rows (job_id, business_id, row_number, row_digest, email, state, imported_client_id)
       values ($1, $2, 2, 'digest-lou', $3, 'create', $4)`,
      [rows[0]!.id, business.id, email, lou.client],
    );
    await db.query(
      `insert into public.gift_cards (business_id, code, initial_amount_cents, remaining_amount_cents, buyer_name, recipient_name, recipient_email, expires_at)
       values ($1, $2, 5000, 5000, 'Paul', 'Lou', $3, now() + interval '1 year')`,
      [
        business.id,
        `HIG-${randomUUID().slice(0, 4).toUpperCase()}-ABCD`,
        email,
      ],
    );
    const before = await requestOf(lou.request);

    expect((await erase(ines.client)).error).toBeNull();

    expect(await visitOf(ines.appointment)).toEqual(ERASED_VISIT);
    expect(await requestOf(lou.request)).toEqual(before);
    expect(await requestOf(waiting.request)).toMatchObject({
      status: "pending",
      client_email: email,
    });
    expect(
      await one(
        `select (select email from public.crm_import_rows where business_id = $1) as imported,
                (select recipient_email from public.gift_cards where business_id = $1) as card`,
        business.id,
      ),
    ).toEqual({ imported: email, card: email });
  });

  it("a waitlist request under a former address goes too", async () => {
    const ines = await person(email);
    // Joined before the service was to be approved.
    await db.query(
      "update public.services set requires_approval = false where id = $1",
      [service],
    );
    await db.query(
      `insert into private.waitlist_requests (business_id, service_id, windows, any_time, first_name, email, state,
         active_until, confirm_token_hash, confirm_expires_at, request_id, fingerprint, network_key, confirmed_at)
       values ($1, $2, '[]', true, 'Inès', $3, 'active', now() + interval '2 days',
         gen_random_uuid()::text, now() + interval '1 hour', gen_random_uuid(), 'test', 'test', now())`,
      [business.id, service, email],
    );
    await db.query(
      "update public.services set requires_approval = true where id = $1",
      [service],
    );
    await db.query("update public.clients set email = $2 where id = $1", [
      ines.client,
      `ines-new-${randomUUID()}@client.test`,
    ]);
    expect((await erase(ines.client)).error).toBeNull();
    expect(
      await one(
        "select count(*)::int as n from private.waitlist_requests where business_id = $1",
        business.id,
      ),
    ).toEqual({ n: 0 });
  });

  it("waits for an approval under way instead of deadlocking", async () => {
    const ines = await person(email);
    await db.query(
      "update public.booking_requests set requested_starts_at = now() + interval '3 days' where id = $1",
      [ines.request],
    );
    const { version } = await one(
      "select version from public.clients where id = $1",
      ines.client,
    );
    const approval = await openTransaction({ userId: owner.userId });
    const erasure = await openTransaction({
      role: "authenticated",
      userId: owner.userId,
    });
    try {
      // The approval's first two locks.
      await approval.connection.query(
        "select pg_advisory_xact_lock(hashtextextended('business_schedule:' || $1::text, 0))",
        [business.id],
      );
      await approval.connection.query(
        "select id from public.booking_requests where id = $1 for update",
        [ines.request],
      );
      const erased = erasure.connection
        .query("select public.privacy_erase_client($1, $2, $3)", [
          business.id,
          ines.client,
          version,
        ])
        .then(
          () => "erased",
          (error: Error) => error.message,
        );
      await waitUntilBlocked(erasure.pid);
      expect(await blockingPids(erasure.pid)).toContain(approval.pid);
      await approval.connection.query("set local role authenticated");
      await approval.connection.query(
        "select public.approve_booking_request($1, $2)",
        [business.id, ines.request],
      );
      await closeTransaction(approval, "commit");
      expect(await erased).toBe("client_has_upcoming_appointments");
    } finally {
      await closeTransaction(approval, "rollback").catch(() => {});
      await closeTransaction(erasure, "rollback");
    }
  });

  it("customers erased before the migration are completed by it, the others untouched", async () => {
    const before = await person(email);
    const active = await person(`lou-${randomUUID()}@client.test`);
    await db.query(
      "update public.clients set erased_at = now(), email = null where id = $1",
      [before.client],
    );
    // The migration's own last statement.
    const sql = readFileSync(
      "supabase/migrations/20261228100000_client_erasure_complete.sql",
      "utf8",
    );
    await db.query(sql.slice(sql.lastIndexOf("do $$")));
    expect(await visitOf(before.appointment)).toEqual(ERASED_VISIT);
    expect(await visitOf(active.appointment)).toMatchObject({
      service_address: "12 rue Secrète",
      access_notes: "Code 4321",
    });
  });
});
