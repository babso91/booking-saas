import { randomUUID } from "node:crypto";

import { expect, it } from "vitest";

import {
  createBusiness,
  createProfessional,
  createService,
  db,
  insertAppointment,
} from "./support/fixtures";

// One professional against another's business: every table and every function
// a signed-in account may reach, listed by the database itself, so that new
// ones are covered the day they appear. The business's own owner runs the
// same sweep: it must find plenty, or the sweep sees nothing.

const MARK = "ISOLATION-MARK";

/** What a function's argument of each type is tried with. */
function sample(type: string, serviceId: string): unknown {
  if (type === "uuid") return randomUUID();
  if (type === "uuid[]") return [serviceId];
  if (type.startsWith("json")) return "{}";
  if (type === "boolean") return true;
  if (type === "date") return "2027-02-01";
  if (type.startsWith("timestamp")) return "2027-02-01T10:00:00Z";
  if (type.startsWith("time")) return "10:00";
  if (/^(small|big)?int|^numeric|^double/.test(type)) return 1;
  if (type === "text[]") return ["x"];
  if (type === "text" || type.startsWith("character")) return "abc";
  return null;
}

async function sweep(own: boolean): Promise<string[]> {
  const owner = await createProfessional("isolation-owner");
  const target = await createBusiness(owner.userId, { name: MARK });
  const serviceId = await createService(target.id, { name: MARK });
  const insert = async (sql: string, values: unknown[]) =>
    (await db.query<{ id: string }>(sql, values)).rows[0]!.id;
  const clientId = await insert(
    `insert into public.clients (business_id, first_name, email)
     values ($1, $2, $3) returning id`,
    [target.id, MARK, `isolation-${randomUUID()}@test.local`],
  );
  const noteId = await insert(
    `insert into public.client_notes (business_id, client_id, content)
     values ($1, $2, $3) returning id`,
    [target.id, clientId, MARK],
  );
  const appointmentId = await insertAppointment({
    businessId: target.id,
    clientId,
    serviceId,
    startsAt: "2027-02-02T10:00:00Z",
    endsAt: "2027-02-02T11:00:00Z",
  });
  const ids: Record<string, string> = {
    p_business_id: target.id,
    p_service_id: serviceId,
    p_client_id: clientId,
    p_note_id: noteId,
    p_appointment_id: appointmentId,
    p_user_id: owner.userId,
  };

  const caller = own ? owner : await createProfessional("isolation-other");
  const home = own ? target : await createBusiness(caller.userId);
  const found: string[] = [];

  // Tables, through the public API.
  const { rows: tables } = await db.query<{ name: string; scoped: boolean }>(
    `select c.relname as name, exists (
       select from pg_attribute a where a.attrelid = c.oid
         and a.attname = 'business_id' and not a.attisdropped) as scoped
     from pg_class c
     where c.relnamespace = 'public'::regnamespace
       and c.relkind in ('r', 'v', 'p')`,
  );
  await Promise.all(
    tables.map(async ({ name, scoped }) => {
      const table = () => caller.client.from(name as "clients");
      const { data } = await table().select("*").limit(1000);
      const text = JSON.stringify(data ?? []);
      if (text.includes(target.id) || text.includes(MARK))
        found.push(`read ${name}`);
      if (own || !scoped) return;
      const moved = await table()
        .update({ business_id: home.id })
        .eq("business_id", target.id)
        .select();
      if (moved.data?.length) found.push(`update ${name}`);
      const removed = await table()
        .delete()
        .eq("business_id", target.id)
        .select();
      if (removed.data?.length) found.push(`delete ${name}`);
    }),
  );
  if (!own) {
    const seat = { business_id: target.id, user_id: caller.userId };
    const members = () => caller.client.from("business_members");
    const joined = await members()
      .insert({ ...seat, role: "owner" })
      .select();
    if (joined.data?.length) found.push("join");
    const moved = await members()
      .update(seat)
      .eq("user_id", caller.userId)
      .select();
    if (moved.data?.length) found.push("move");
    const planted = await caller.client
      .from("clients")
      .insert({ business_id: target.id, first_name: "x" })
      .select();
    if (planted.data?.length) found.push("plant");
  }

  // Functions, with the caller's own claims; nothing is kept.
  const session = (await caller.client.auth.getSession()).data.session!;
  const claims = Buffer.from(
    session.access_token.split(".")[1]!,
    "base64url",
  ).toString();
  const { rows: functions } = await db.query<{
    name: string;
    args: string[] | null;
    types: string[];
  }>(
    `select p.proname as name, p.proargnames[1:p.pronargs] as args,
       array(select format_type(t, null) from unnest(p.proargtypes) t) as types
     from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
       and p.prorettype <> 'trigger'::regtype
       and has_function_privilege('authenticated', p.oid, 'execute')`,
  );
  const { rows: stores } = await db.query<{ name: string }>(
    `select format('%I.%I', t.table_schema, t.table_name) as name
     from information_schema.tables t
     join information_schema.columns c using (table_schema, table_name)
     where t.table_schema in ('public', 'private')
       and t.table_type = 'BASE TABLE' and c.column_name = 'business_id'`,
  );
  const state = `select md5(string_agg(h, '' order by h)) as h from (${[
    ...stores.map(
      ({ name }) =>
        `select md5(x::text) as h from ${name} x where business_id = '${target.id}'`,
    ),
    `select md5(x::text) as h from public.businesses x where id = '${target.id}'`,
    `select md5(x::text) as h from public.profiles x where id = '${owner.userId}'`,
  ].join(" union all ")}) s`;

  const connection = await db.connect();
  try {
    await connection.query("begin");
    await connection.query("set local statement_timeout = '5s'");
    const before = (await connection.query<{ h: string }>(state)).rows[0]!.h;
    for (const { name, args, types } of functions) {
      const values = types.map(
        (type, index) =>
          (type === "uuid" && ids[args?.[index] ?? ""]) ||
          sample(type, serviceId),
      );
      const list = types.map((type, i) => `$${i + 1}::${type}`).join(", ");
      await connection.query("savepoint call");
      let rows: unknown[] | undefined;
      try {
        await connection.query(
          "select set_config('request.jwt.claims', $1, true)",
          [claims],
        );
        await connection.query("set local role authenticated");
        rows = (
          await connection.query(
            `select to_jsonb(r) from public."${name}"(${list}) r`,
            values,
          )
        ).rows;
      } catch {
        // Refused.
      }
      if (rows) {
        await connection.query("reset role");
        if (JSON.stringify(rows).includes(MARK)) found.push(`leak ${name}`);
        const after = (await connection.query<{ h: string }>(state)).rows[0]!.h;
        if (after !== before) found.push(`change ${name}`);
      }
      await connection.query("rollback to savepoint call");
    }
  } finally {
    await connection.query("rollback");
    connection.release();
  }
  return found;
}

it("gives another professional nothing of a business, and changes nothing", async () => {
  expect(await sweep(false)).toEqual([]);
}, 60_000);

it("would see it: the owner reaches her own", async () => {
  expect(await sweep(true)).toEqual(
    expect.arrayContaining([
      "read clients",
      "read appointments",
      "leak crm_client_profile",
      "change crm_create_client_note",
    ]),
  );
}, 60_000);
