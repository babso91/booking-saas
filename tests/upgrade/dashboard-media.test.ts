import { expect, it } from "vitest";
import {
  createBusiness,
  createProfessional,
  db,
} from "../integration/support/fixtures";
import { migrateUp, resetTo } from "./support";

it("preserves existing businesses and applies the dashboard media and notification migrations", async () => {
  resetTo("20261122180000");
  const owner = await createProfessional("dashboard-media-upgrade");
  const business = await createBusiness(owner.userId);
  const snapshot = () =>
    db.query(
      "select id, name, slug, timezone from public.businesses where id = $1",
      [business.id],
    );
  const before = (await snapshot()).rows;
  const bucket = () =>
    db.query(
      "select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'dashboard-media'",
    );
  expect((await bucket()).rows).toEqual([]);
  migrateUp();
  expect((await snapshot()).rows).toEqual(before);
  expect((await bucket()).rows).toEqual([
    {
      public: false,
      file_size_limit: "4194304",
      allowed_mime_types: ["image/webp"],
    },
  ]);
  const policies = await db.query(
    "select permissive from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'dashboard media via server only'",
  );
  expect(policies.rows).toEqual([{ permissive: "RESTRICTIVE" }]);
  const versions = await db.query(
    "select version from supabase_migrations.schema_migrations where version > '20261122180000' order by version",
  );
  expect(versions.rows.map((row) => row.version)).toEqual(
    expect.arrayContaining(["20261129173000", "20261130193000"]),
  );
});
