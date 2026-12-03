import { beforeAll, describe, expect, it } from "vitest";

import {
  createBusiness,
  createProfessional,
  db,
} from "../integration/support/fixtures";
import { migrateUp, resetTo } from "./support";

// Upgrade with businesses already there: each gets its code and reserves its
// address; nothing of the business itself changes.

describe("upgrade to the permanent address", () => {
  let ids: string[];
  let before: string;
  const hash = async () =>
    (
      await db.query(
        "select md5(string_agg(to_jsonb(b)::text, '|' order by b.id)) as hash from public.businesses b",
      )
    ).rows[0].hash as string;

  beforeAll(async () => {
    resetTo("20261122180000");
    const owner = await createProfessional("address-upgrade");
    ids = [];
    for (let i = 0; i < 20; i += 1)
      ids.push((await createBusiness(owner.userId)).id);
    before = await hash();
    migrateUp();
  }, 300_000);

  it("gives each business one code and its address, and rewrites none", async () => {
    expect(await hash()).toBe(before);
    const { rows } = await db.query(
      `select b.id from public.businesses b
       join private.business_public_codes c on c.business_id = b.id
       join private.business_slugs s on s.business_id = b.id and s.slug = b.slug::text`,
    );
    expect(rows.map((row) => row.id).sort()).toEqual(ids.sort());
  });
});
