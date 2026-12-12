import { createHash, randomBytes, randomUUID } from "node:crypto";
import { it, expect } from "vitest";
import { PDFDocument } from "pdf-lib";
import { generateDocuments } from "@/features/client-receipts/worker";
import {
  anonClient,
  bookingClient,
  createBusiness,
  createClientRecord,
  createProfessional,
  createService,
  db,
  insertAppointment,
} from "./support/fixtures";

const admin = bookingClient();
async function prepare() {
  const { client, userId } = await createProfessional("documents");
  const { id } = await createBusiness(userId, { timezone: "UTC" });
  const serviceId = await createService(id, {
    name: "Coupe",
    priceCents: 6500,
  });
  const email = randomUUID() + "@test.local";
  const clientId = await createClientRecord(id, email, "Lou");
  const issuer = {
    verified: true,
    name: "Atelier EI",
    siren: "000000000",
    address: "Lyon",
    details: "Entreprise individuelle",
    vatRateBps: 0,
  };
  const buyer = { verified: true, name: "Lou Élie", address: "Rue test" };
  const profiles = async () => {
    await client
      .rpc("receipt_profile", { p_business_id: id, p_profile: issuer })
      .throwOnError();
    await client
      .rpc("receipt_profile", {
        p_business_id: id,
        p_client_id: clientId,
        p_profile: buyer,
      })
      .throwOnError();
  };
  const add = (hour: number) =>
    insertAppointment({
      businessId: id,
      serviceId,
      clientId,
      startsAt: "2025-01-01T" + hour + ":00:00Z",
      endsAt: "2025-01-01T" + (hour + 1) + ":00:00Z",
    });
  const finish = (appointment: string) =>
    db.query("update public.appointments set status='completed' where id=$1", [
      appointment,
    ]);
  const read = (appointment: string) => ({
    p_business_id: id,
    p_appointment_id: appointment,
    p_kind: "visit",
  });
  const rows = async () =>
    (
      await db.query(
        "select id,serial,payload,pdf from private.client_documents where business_id=$1 order by serial",
        [id],
      )
    ).rows;
  return {
    client,
    email,
    userId,
    id,
    serviceId,
    clientId,
    profiles,
    add,
    finish,
    read,
    rows,
  };
}
it("numbers once, freezes the price, and renders professional and client documents privately", async () => {
  const x = await prepare();
  await x.profiles();
  const a = await x.add(10),
    b = await x.add(12);
  expect(await x.rows()).toEqual([]);
  await Promise.all([x.finish(a), x.finish(b)]);
  await x.finish(a);
  await db.query("update public.services set price_cents=7000 where id=$1", [
    x.serviceId,
  ]);
  const docs = await x.rows();
  expect(docs.map((d) => d.payload.number)).toEqual([1, 2]);
  expect(docs[0].payload.total).toBe(6500);
  expect((await x.client.rpc("receipt_read", x.read(a))).data).toMatchObject({
    state: "pending",
    base64: null,
  });
  // The integration worker shares a queue with the rest of the suite.
  // Order our fixtures first without consuming other tests' documents.
  await db.query(
    "update private.client_documents set retry_at='2000-01-01' where business_id=$1",
    [x.id],
  );
  const renders = await Promise.all([
    generateDocuments(admin, 1),
    generateDocuments(admin, 1),
  ]);
  expect(renders.map((r) => r.stored)).toEqual([1, 1]);
  const { data } = await x.client.rpc("receipt_read", x.read(a)).throwOnError();
  expect(data).toMatchObject({ state: "ready" });
  const pdf = await PDFDocument.load((data as { base64: string }).base64);
  expect(pdf.getTitle()).toContain("Facture");
  const other = await createProfessional("other");
  expect((await other.client.rpc("receipt_read", x.read(a))).error?.code).toBe(
    "42501",
  );
  expect(
    (await anonClient().rpc("receipt_read", x.read(a))).error,
  ).toBeTruthy();
  expect((await x.client.rpc("client_document_claim")).error).toBeTruthy();
  expect(
    (
      await admin.rpc("client_hub_receipt", {
        ...x.read(a),
        p_session_token: randomUUID(),
      })
    ).error,
  ).toBeTruthy();
  const token = randomBytes(32).toString("hex");
  await db.query(
    "insert into public.client_hub_access(business_id,client_id,email,granted_by) values ($1,$2,$3,$4)",
    [x.id, x.clientId, x.email, x.userId],
  );
  await db.query(
    "with acct as (insert into private.client_hub_accounts(email) values($1) returning id) insert into private.client_hub_sessions(account_id,token_hash,created_at,expires_at,last_seen_at) select id,$2,now(),now()+interval '1 hour',now() from acct",
    [x.email, createHash("sha256").update(token).digest("hex")],
  );
  const readHub = () =>
    admin.rpc("client_hub_receipt", { ...x.read(a), p_session_token: token });
  expect((await readHub().throwOnError()).data).toEqual(data);
  await db.query(
    "update public.client_hub_access set revoked_at=now(),revoked_by=$1,revocation='withdrawn' where client_id=$2",
    [x.userId, x.clientId],
  );
  expect((await readHub()).error?.message).toContain("client_hub_not_found");
  const replacement = await createClientRecord(
    x.id,
    randomUUID() + "@test.local",
  );
  await db.query("update public.appointments set client_id=$1 where id=$2", [
    replacement,
    a,
  ]);
  expect((await x.client.rpc("receipt_read", x.read(a))).data).toBeNull();
});
it("creates a non-fiscal visit document without verified identities, never on a no-show", async () => {
  const x = await prepare(),
    a = await x.add(10),
    b = await x.add(15);
  await db.query(
    "update public.appointments set status='no_show' where id=$1",
    [a],
  );
  await x.finish(b);
  const rows = await x.rows();
  expect(rows).toHaveLength(1);
  expect(rows[0].payload).toMatchObject({
    issuer: null,
    number: null,
    advance: 0,
  });
  await db.query(
    "update private.client_documents set retry_at='2000-01-01' where business_id=$1",
    [x.id],
  );
  await generateDocuments(admin, 1);
  expect((await x.client.rpc("receipt_read", x.read(b))).data).toMatchObject({
    state: "ready",
  });
  expect(
    (await PDFDocument.load((await x.rows())[0].pdf)).getTitle(),
  ).toContain("Attestation");
});

// Same trigger contract with or without the separate Connect migration.
// A transaction-local fixture has no Stripe key or external side effect.
it.each([true, false, null])(
  "freezes an advance once, mode=%s",
  async (live) => {
    const x = await prepare();
    await x.profiles();
    const a = await x.add(14);
    const tx = await db.connect();
    try {
      await tx.query("begin");
      await tx.query(`create temporary table client_checkouts(
   business_id uuid,appointment_id uuid,bound_client uuid,state text,rule jsonb,amount int,
   paid_at timestamptz,livemode boolean,event_id text,intent text
  ) on commit drop;
  create trigger deposit_document after update of state on pg_temp.client_checkouts
   for each row execute function private.capture_client_document()`);
      await tx.query(
        `insert into pg_temp.client_checkouts values ($1,$2,$3,'pending','{"mode":"deposit","label":"arrhes"}',1625,now(),$4,'evt_fixture','pi_fixture')`,
        [x.id, a, x.clientId, live],
      );
      await tx.query("update pg_temp.client_checkouts set state='refund_due'");
      const docs = async () =>
        (
          await tx.query(
            "select payload from private.client_documents where appointment_id=$1 order by kind",
            [a],
          )
        ).rows.map((d) => d.payload);
      expect(await docs()).toHaveLength(0);
      await tx.query("update pg_temp.client_checkouts set state='confirmed'");
      await tx.query("update pg_temp.client_checkouts set state='confirmed'");
      await tx.query(
        "update public.appointments set status='completed' where id=$1",
        [a],
      );
      const snapshots = await docs();
      expect(snapshots).toMatchObject([
        { kind: "deposit", advance: 1625, live, number: null },
        { kind: "visit", advance: 1625, live, number: live ? 1 : null },
      ]);
    } finally {
      await tx.query("rollback");
      tx.release();
    }
  },
);
