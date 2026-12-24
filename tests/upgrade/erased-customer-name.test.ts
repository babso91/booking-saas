import { expect, it } from "vitest";

import {
  createBusiness,
  createClientRecord,
  createProfessional,
  createService,
  db,
  insertAppointment,
} from "../integration/support/fixtures";
import { migrateUp, resetTo } from "./support";

it("renames the customers already erased, nobody else, whoever bears that name", async () => {
  resetTo("20270106100000");
  const { userId, client } = await createProfessional("erased-name");
  const { id } = await createBusiness(userId);
  const serviceId = await createService(id);
  let n = 0;
  const past = async (clientId: string) =>
    insertAppointment({
      businessId: id,
      clientId,
      serviceId,
      startsAt: `2025-01-0${2 + n}T10:00:00Z`,
      endsAt: `2025-01-0${2 + n++}T11:00:00Z`,
      status: "completed",
    });
  const erased = await createClientRecord(id, "gone@test.local", "Inès");
  await past(erased);
  // Someone who typed these words as a name is not erased.
  const named = await createClientRecord(
    id,
    "named@test.local",
    "Cliente effacée",
  );
  await past(named);
  const { rows } = await db.query<{ version: number }>(
    "select version from public.clients where id = $1",
    [erased],
  );
  await client
    .rpc("privacy_erase_client", {
      p_business_id: id,
      p_client_id: erased,
      p_expected_version: rows[0]!.version,
    })
    .throwOnError();

  const names = async () =>
    (
      await db.query<{ id: string; record: string; visit: string }>(
        `select c.id, c.first_name as record, a.client_first_name_snapshot as visit
           from public.clients c join public.appointments a on a.client_id = c.id
          where c.business_id = $1 order by c.erased_at nulls last`,
        [id],
      )
    ).rows;
  const old = "Cliente effacée";
  expect(await names()).toEqual([
    { id: erased, record: old, visit: old },
    { id: named, record: old, visit: old },
  ]);

  migrateUp();

  expect(await names()).toEqual([
    { id: erased, record: "Personne effacée", visit: "Personne effacée" },
    { id: named, record: old, visit: old },
  ]);
  // Nothing in the database writes the former text any more.
  const { rows: writers } = await db.query(
    "select proname from pg_catalog.pg_proc where prosrc like '%Cliente effacée%'",
  );
  expect(writers).toEqual([]);
});
