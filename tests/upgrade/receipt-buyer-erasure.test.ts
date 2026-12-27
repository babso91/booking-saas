import { expect, it } from "vitest";
import {
  createBusiness,
  createProfessional,
  createClientRecord,
  createService,
  db,
  insertAppointment,
} from "../integration/support/fixtures";
import { migrateUp, resetTo } from "./support";

it("removes historical buyer profiles only for erased clients, even when invoicing is disabled", async () => {
  resetTo("20261224100000");
  const { userId, client } = await createProfessional("buyer-upgrade");
  const { id } = await createBusiness(userId);
  const business = { p_business_id: id };
  const serviceId = await createService(id);
  const buyer = {
    verified: true,
    name: "Profil test",
    address: "Adresse test",
  };
  const add = async (email: string) => {
    const clientId = await createClientRecord(id, email);
    const args = { ...business, p_client_id: clientId };
    await client
      .rpc("receipt_profile", { ...args, p_profile: buyer })
      .throwOnError();
    return args;
  };
  const gone = await add("erased@test.local"),
    kept = await add("kept@test.local");
  await client
    .rpc("receipt_profile", {
      ...business,
      p_profile: {
        verified: true,
        enabled: true,
        name: "Salon EI",
        siren: "000000000",
        address: "Lyon",
        details: "EI",
        vatRateBps: 0,
      },
    })
    .throwOnError();
  await insertAppointment({
    businessId: id,
    clientId: gone.p_client_id,
    serviceId,
    startsAt: "2025-01-02T10:00:00Z",
    endsAt: "2025-01-02T11:00:00Z",
    status: "completed",
  });
  await client
    .rpc("receipt_profile", {
      ...business,
      p_profile: { verified: true, enabled: false },
    })
    .throwOnError();
  const version = (
    await db.query("select version from public.clients where id=$1", [
      gone.p_client_id,
    ])
  ).rows[0].version;
  expect(
    (
      await client
        .rpc("privacy_erase_client", { ...gone, p_expected_version: version })
        .throwOnError()
    ).data,
  ).toMatchObject({ erased: true });
  const profiles = async () =>
    (
      await db.query(
        "select * from private.receipt_buyers where business_id=$1",
        [id],
      )
    ).rows;
  const documents = async () =>
    (
      await db.query(
        "select * from private.client_documents where business_id=$1",
        [id],
      )
    ).rows;
  const before = await profiles();
  expect(before).toHaveLength(2);
  const archive = await documents();
  expect(archive).toMatchObject([
    { payload: { number: 1, buyerAddress: buyer.address } },
  ]);
  migrateUp();
  expect(await profiles()).toEqual(
    before.filter((b) => b.client_id === kept.p_client_id),
  );
  expect(await documents()).toEqual(archive);
  expect((await client.rpc("receipt_settings", gone)).error?.code).toBe(
    "42501",
  );
  expect((await client.rpc("receipt_settings", kept)).data).toMatchObject({
    enabled: false,
    name: buyer.name,
  });
  expect(
    (await client.rpc("receipt_profile", { ...gone, p_profile: buyer })).error
      ?.code,
  ).toBe("42501");
});
