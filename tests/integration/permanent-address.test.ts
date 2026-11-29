import { randomUUID } from "node:crypto";

import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { getPublicBusiness } from "@/features/businesses/data/public-business";
import { parsePublicCode } from "@/features/public-address/address";
import {
  readPublicAddress,
  resolvePublicCode,
} from "@/features/public-address/data";
import type { AppSupabaseClient } from "@/lib/supabase/types";
import type { Database } from "@/types/database.generated";

import {
  anonClient,
  createBusiness,
  createProfessional,
  db,
  env,
  uniqueSlug,
  type Professional,
} from "./support/fixtures";

// Her permanent public address (docs/PUBLIC_ADDRESS_CONTRACT.md).

const APP = "http://localhost:3000";
const service = createClient<Database>(env.apiUrl, env.serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
}) as AppSupabaseClient;

let owner: Professional;
let stranger: Professional;

beforeAll(async () => {
  process.env.NEXT_PUBLIC_APP_URL = APP;
  process.env.NEXT_PUBLIC_SUPABASE_URL = env.apiUrl;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = env.anonKey;
  owner = await createProfessional("address");
  stranger = await createProfessional("address-stranger");
});
afterEach(() => {
  delete process.env.SITE_DOMAINS_ENABLED;
  delete process.env.SITE_PLATFORM_HOSTS;
});

const codeOf = async (id: string) =>
  (await readPublicAddress(owner.client, id)).code;
const resolve = (code: string) => resolvePublicCode(anonClient(), code);
async function rename(
  who: Professional,
  id: string,
  expected: string,
  slug: string,
) {
  const { data, error } = await who.client.rpc("rename_business_slug", {
    p_business_id: id,
    p_expected_slug: expected,
    p_slug: slug,
  });
  return error?.message ?? data;
}
const slugOf = async (id: string) =>
  (await db.query("select slug from public.businesses where id = $1", [id]))
    .rows[0].slug as string;
const refused = (sql: string, values: unknown[] = []) =>
  expect(db.query(sql, values)).rejects.toThrow("permanent_identity");

describe("the permanent code", () => {
  it("is one per business, unambiguous, upper case, read by its members only", async () => {
    const a = await createBusiness(owner.userId);
    const b = await createBusiness(owner.userId);
    const codes = [await codeOf(a.id), await codeOf(b.id)];
    expect(new Set(codes).size).toBe(2);
    for (const code of codes) expect(parsePublicCode(code)).toBe(code);
    expect(await codeOf(a.id)).toBe(codes[0]);
    await expect(readPublicAddress(stranger.client, a.id)).rejects.toThrow();
    await expect(readPublicAddress(anonClient(), a.id)).rejects.toThrow();
    for (const client of [owner.client, anonClient()]) {
      const { error } = await client
        .schema("private" as never)
        .from("business_public_codes" as never)
        .select("*");
      expect(error).not.toBeNull();
    }
  });

  it("generates well-formed codes that do not repeat", async () => {
    const { rows } = await db.query<{ code: string }>(
      "select private.new_public_code() as code from generate_series(1, 5000)",
    );
    expect(new Set(rows.map((r) => r.code)).size).toBe(5000);
    expect(rows.every((r) => parsePublicCode(r.code) === r.code)).toBe(true);
  });

  it("leads to her address in either case; unknown or malformed, nowhere", async () => {
    const business = await createBusiness(owner.userId);
    const code = await codeOf(business.id);
    expect(await resolve(code)).toBe(`${APP}/b/${business.slug}`);
    expect(await resolve(code.toLowerCase())).toBe(`${APP}/b/${business.slug}`);
    for (const bad of ["2222222222", "SHORT", `${code}A`, "O0I1LLLLLL", "//x"])
      expect(await resolve(bad)).toBeNull();
  });

  it("never changes hands, even written by the database itself", async () => {
    const a = await createBusiness(owner.userId);
    const b = await createBusiness(owner.userId);
    const code = await codeOf(a.id);
    const table = "private.business_public_codes";
    await refused(`update ${table} set code = '2222222222' where code = $1`, [
      code,
    ]);
    await refused(`update ${table} set business_id = $2 where code = $1`, [
      code,
      b.id,
    ]);
    await refused(`update ${table} set business_id = null where code = $1`, [
      code,
    ]);
    await refused(`delete from ${table} where code = $1`, [code]);
    await refused(`truncate ${table}`);
    await refused(`delete from private.business_slugs where slug = $1`, [
      a.slug,
    ]);
    await expect(
      db.query("update public.businesses set id = $2 where id = $1", [
        a.id,
        randomUUID(),
      ]),
    ).rejects.toThrow(/foreign key/);
    await expect(
      db.query(
        `insert into ${table} (code, business_id) values ('2222222229', $1)`,
        [a.id],
      ),
    ).rejects.toThrow(/unique/);
  });
});

describe("her address", () => {
  it("is only changed through rename_business_slug; her other columns stay hers", async () => {
    const business = await createBusiness(owner.userId);
    for (const patch of [
      { slug: uniqueSlug("direct") },
      { id: randomUUID() },
    ]) {
      const { error } = await owner.client
        .from("businesses")
        .update(patch)
        .eq("id", business.id);
      expect(error?.code).toBe("42501");
    }
    const { data, error } = await owner.client
      .from("businesses")
      .update({
        name: "Nouveau nom",
        description: "d",
        contact_email: "n@test.local",
        phone: "0612345678",
        location: "Lyon",
        timezone: "Europe/Brussels",
        cancellation_policy: "24 h",
      })
      .eq("id", business.id)
      .select("slug, name")
      .single();
    expect(error).toBeNull();
    expect(data).toEqual({ slug: business.slug, name: "Nouveau nom" });
    expect(await slugOf(business.id)).toBe(business.slug);
  });

  it("every former address keeps finding her; the code follows the current one", async () => {
    const business = await createBusiness(owner.userId);
    const code = await codeOf(business.id);
    const [second, third] = [uniqueSlug("deux"), uniqueSlug("trois")];
    expect(await rename(owner, business.id, business.slug, second)).toBe(
      second,
    );
    expect(await rename(owner, business.id, second, third)).toBe(third);
    for (const slug of [business.slug, second, third, third.toUpperCase()])
      expect((await getPublicBusiness(anonClient(), slug))?.slug).toBe(third);
    expect(await resolve(code)).toBe(`${APP}/b/${third}`);
    // Back to one of her own: allowed, and the others still find her.
    expect(await rename(owner, business.id, third, business.slug)).toBe(
      business.slug,
    );
    expect((await getPublicBusiness(anonClient(), third))?.slug).toBe(
      business.slug,
    );
    expect(await codeOf(business.id)).toBe(code);
  });

  it("refuses another's current or former address, reserved words, strangers, a stale tab", async () => {
    const mine = await createBusiness(owner.userId);
    const theirs = await createBusiness(stranger.userId);
    const next = uniqueSlug("suite");
    expect(await rename(stranger, theirs.id, theirs.slug, next)).toBe(next);
    for (const taken of [theirs.slug, next]) {
      expect(await rename(owner, mine.id, mine.slug, taken)).toBe("slug_taken");
      const { data } = await owner.client.rpc("check_slug_availability", {
        p_slug: taken,
      });
      expect(data).toEqual([
        { slug: taken, available: false, reason: "taken" },
      ]);
      await expect(
        createBusiness(owner.userId, { slug: taken }),
      ).rejects.toThrow(/slug/);
      // Not even the database, past the application.
      await expect(
        db.query("update public.businesses set slug = $2 where id = $1", [
          mine.id,
          taken,
        ]),
      ).rejects.toThrow(/slug/);
    }
    expect(await rename(owner, mine.id, mine.slug, "admin")).toBe(
      "slug_reserved",
    );
    expect(await rename(owner, mine.id, mine.slug, "é!")).toBe("invalid_input");
    expect(await rename(owner, mine.id, "autre", uniqueSlug("x"))).toBe(
      "context_changed",
    );
    expect(await rename(stranger, mine.id, mine.slug, uniqueSlug("x"))).toBe(
      "forbidden",
    );
    const anon = await anonClient().rpc("rename_business_slug", {
      p_business_id: mine.id,
      p_expected_slug: mine.slug,
      p_slug: uniqueSlug("x"),
    });
    expect(anon.error).not.toBeNull();
    const admin = await createProfessional("address-admin");
    await db.query(
      "insert into public.business_members (business_id, user_id, role) values ($1, $2, 'admin')",
      [mine.id, admin.userId],
    );
    expect(await rename(admin, mine.id, mine.slug, uniqueSlug("x"))).toBe(
      "forbidden",
    );
    expect(await slugOf(mine.id)).toBe(mine.slug);
  });

  it("concurrent claims of one address: one winner; two tabs of hers: one change", async () => {
    const a = await createBusiness(owner.userId);
    const b = await createBusiness(stranger.userId);
    const wanted = uniqueSlug("voulu");
    const results = await Promise.all([
      rename(owner, a.id, a.slug, wanted),
      rename(stranger, b.id, b.slug, wanted),
    ]);
    expect(results.sort()).toEqual(["slug_taken", wanted].sort());

    const c = await createBusiness(owner.userId);
    const tabs = [uniqueSlug("t"), uniqueSlug("u")];
    const both = await Promise.all(
      tabs.map((slug) => rename(owner, c.id, c.slug, slug)),
    );
    expect(both.filter((r) => r === "context_changed")).toHaveLength(1);
    expect(tabs).toContain(await slugOf(c.id));

    const claimed = uniqueSlug("neuf");
    const created = await Promise.allSettled(
      [owner, stranger].map((who) =>
        createBusiness(who.userId, { slug: claimed }),
      ),
    );
    expect(created.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("a business holds 10 addresses at most, and can still go back to them", async () => {
    const business = await createBusiness(owner.userId);
    let current = business.slug;
    const held = async () =>
      (
        await db.query(
          "select count(*)::int as n from private.business_slugs where business_id = $1",
          [business.id],
        )
      ).rows[0].n as number;
    for (let n = 2; n <= 9; n += 1) {
      const next = uniqueSlug(`n${n}`);
      expect(await rename(owner, business.id, current, next)).toBe(next);
      current = next;
    }
    // Unchanged, or back to one of hers: nothing is used up.
    expect(await rename(owner, business.id, current, current)).toBe(current);
    expect(await rename(owner, business.id, current, business.slug)).toBe(
      business.slug,
    );
    expect(await rename(owner, business.id, business.slug, current)).toBe(
      current,
    );
    expect(await held()).toBe(9);

    // One place left, two requests that both started before either ended.
    const lock = await db.connect();
    const wanted = [uniqueSlug("p"), uniqueSlug("q")];
    let both: Promise<(string | null)[]>;
    try {
      await lock.query("begin");
      await lock.query(
        "select 1 from public.businesses where id = $1 for update",
        [business.id],
      );
      both = Promise.all(
        wanted.map((slug) => rename(owner, business.id, current, slug)),
      );
      await expect
        .poll(async () => {
          const { rows } = await db.query(
            `select count(*)::int as n from pg_stat_activity
             where wait_event_type = 'Lock' and query like '%rename_business_slug%'`,
          );
          return rows[0].n;
        })
        .toBe(2);
      await lock.query("commit");
    } finally {
      lock.release();
    }
    expect((await both).filter((r) => r === "context_changed")).toHaveLength(1);
    expect(await held()).toBe(10);
    current = await slugOf(business.id);

    expect(await rename(owner, business.id, current, uniqueSlug("n11"))).toBe(
      "rate_limited",
    );
    expect(await rename(owner, business.id, current, business.slug)).toBe(
      business.slug,
    );
  });

  it("deleted: the code and every address lead nowhere, for good", async () => {
    const business = await createBusiness(owner.userId);
    const code = await codeOf(business.id);
    const second = uniqueSlug("apres");
    await rename(owner, business.id, business.slug, second);
    await db.query("delete from public.businesses where id = $1", [
      business.id,
    ]);
    expect(await resolve(code)).toBeNull();
    for (const slug of [business.slug, second]) {
      expect(await getPublicBusiness(anonClient(), slug)).toBeNull();
      await expect(createBusiness(stranger.userId, { slug })).rejects.toThrow(
        "slug_taken",
      );
    }
    const other = await createBusiness(stranger.userId);
    await refused(
      "update private.business_public_codes set business_id = $2 where code = $1",
      [code, other.id],
    );
    await refused(
      "update private.business_slugs set business_id = $2 where slug = $1",
      [second, other.id],
    );
    // Recreated under the same internal id: still not given back.
    await expect(
      db.query(
        "insert into public.businesses (id, name, slug, timezone, created_by, contact_email) values ($1, 'X', $2, 'Europe/Paris', $3, 'x@test.local')",
        [business.id, second, owner.userId],
      ),
    ).rejects.toThrow("slug_taken");
  });
});

describe("where the code leads with her own domain", () => {
  async function withDomain(columns: Record<string, string> = {}) {
    const business = await createBusiness(owner.userId);
    const hostname = `salon-${randomUUID().slice(0, 8)}.example.test`;
    const values: Record<string, string> = {
      state: "'active'",
      checked_at: "now() - interval '10 minutes'",
      attempted_at: "now() - interval '11 minutes'",
      ...columns,
    };
    await db.query(
      `insert into private.site_domains
         (business_id, hostname, challenge, proof_expires_at, ${Object.keys(values).join(", ")})
       values ($1, $2, $3, now(), ${Object.values(values).join(", ")})`,
      [business.id, hostname, "a".repeat(32)],
    );
    return { business, hostname, code: await codeOf(business.id) };
  }

  it("verified and answering: her domain, with or without a check running", async () => {
    process.env.SITE_DOMAINS_ENABLED = "true";
    const up = await withDomain();
    expect(await resolve(up.code)).toBe(`https://${up.hostname}/`);
    const running = await withDomain({ attempted_at: "now()" });
    expect(await resolve(running.code)).toBe(`https://${running.hostname}/`);
  });

  it.each([
    ["not verified yet", { state: "'awaiting_dns'" }],
    ["waiting for its certificate", { state: "'provisioning_tls'" }],
    ["lost or expired", { state: "'error'", reason: "'dns_lost'" }],
    ["detached", { state: "'detached'" }],
    ["its last check failed", { attempted_at: "now() - interval '5 minutes'" }],
    [
      "no longer checked",
      {
        checked_at: "now() - interval '3 hours'",
        attempted_at: "now() - interval '4 hours'",
      },
    ],
    ["never checked", { checked_at: "null" }],
  ] as [string, Record<string, string>][])(
    "%s: her Higani address",
    async (_, columns) => {
      process.env.SITE_DOMAINS_ENABLED = "true";
      const { business, code } = await withDomain(columns);
      expect(await resolve(code)).toBe(`${APP}/b/${business.slug}`);
    },
  );

  it("a check she started that fails stops it too", async () => {
    process.env.SITE_DOMAINS_ENABLED = "true";
    const { business, hostname, code } = await withDomain();
    const { rows } = await db.query(
      "select id, generation from private.site_domains where hostname = $1",
      [hostname],
    );
    const { error } = await owner.client.rpc("site_domain_begin_check", {
      p_business_id: business.id,
      p_domain_id: rows[0].id,
      p_expected_generation: rows[0].generation,
      p_target: "target.example.test",
      p_fallback: "fallback.example.test",
    });
    expect(error).toBeNull();
    expect(await resolve(code)).toBe(`https://${hostname}/`);
    await db.query(
      "update private.site_domains set attempted_at = attempted_at - interval '3 minutes' where hostname = $1",
      [hostname],
    );
    expect(await resolve(code)).toBe(`${APP}/b/${business.slug}`);
  });

  it("never when routing by name is off, nor to one of our own names", async () => {
    const { business, hostname, code } = await withDomain();
    expect(await resolve(code)).toBe(`${APP}/b/${business.slug}`);
    process.env.SITE_DOMAINS_ENABLED = "true";
    process.env.SITE_PLATFORM_HOSTS = hostname.toUpperCase();
    expect(await resolve(code)).toBe(`${APP}/b/${business.slug}`);
  });

  it("a name that changed hands only serves its new holder", async () => {
    process.env.SITE_DOMAINS_ENABLED = "true";
    const first = await withDomain();
    await db.query(
      "update private.site_domains set state = 'detached' where hostname = $1",
      [first.hostname],
    );
    const second = await withDomain();
    await db.query(
      "update private.site_domains set hostname = $2 where hostname = $1",
      [second.hostname, first.hostname],
    );
    expect(await resolve(first.code)).toBe(`${APP}/b/${first.business.slug}`);
    expect(await resolve(second.code)).toBe(`https://${first.hostname}/`);
  });
});

describe("domain checks", () => {
  it("a failed check waits its turn, and parallel runs never share a domain", async () => {
    await db.query(
      "update private.site_domains set attempted_at = now() + interval '1 day'",
    );
    const ids: string[] = [];
    for (let i = 0; i < 60; i += 1) {
      const business = await createBusiness(owner.userId);
      const { rows } = await db.query(
        `insert into private.site_domains (business_id, hostname, state, challenge, proof_expires_at)
         values ($1, $2, 'active', $3, now()) returning id`,
        [business.id, `c-${randomUUID()}.example.test`, "a".repeat(32)],
      );
      ids.push(rows[0].id);
    }
    const claim = async () => {
      const { data, error } = await service.rpc("site_domains_claim", {
        p_limit: 25,
        p_every_seconds: 3000,
      });
      if (error) throw error;
      return data.map((row) => row.domain_id);
    };
    const runs = [
      ...(await Promise.all([claim(), claim()])),
      await claim(),
      await claim(),
    ];
    expect(runs.flat().sort()).toEqual(ids.sort());
    // Nothing reported (every check failed): none is taken again at once.
    expect(await claim()).toEqual([]);
    await db.query(
      "update private.site_domains set attempted_at = now() - interval '1 hour' where id = $1",
      [ids[0]],
    );
    expect(await claim()).toEqual([ids[0]]);
    const { error } = await owner.client.rpc("site_domains_claim", {
      p_limit: 1,
      p_every_seconds: 60,
    });
    expect(error).not.toBeNull();
  });
});
