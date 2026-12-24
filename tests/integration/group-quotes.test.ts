import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  acceptPublicGroupQuote,
  createGroupQuote,
  getPublicGroupQuote,
  listGroupQuotes,
  revokeGroupQuote,
} from "@/features/group-quotes/data";
import {
  computeGroupQuoteTotals,
  type GroupQuoteDraft,
} from "@/features/group-quotes/model";

import {
  anonClient,
  bookingClient,
  createBusiness,
  createClientRecord,
  createProfessional,
  createService,
  db,
  randomIp,
} from "./support/fixtures";

type Rpc = (
  name: string,
  args: object,
) => Promise<{
  data: unknown;
  error: { code: string; message: string; hint?: string } | null;
}>;
const rpc = (client: { rpc: unknown }, name: string, args: object) =>
  (client.rpc as Rpc).call(client, name, args);

const admin = bookingClient();

const draft = (over: Partial<GroupQuoteDraft> = {}): GroupQuoteDraft => ({
  title: "Mariage",
  clientName: "Camille",
  eventDate: "12 juin",
  locationNote: "Chez elle, 3 rue des Lilas",
  lines: [
    {
      id: "l1",
      label: "Mariée",
      quantity: 1,
      unitPriceCents: 16_001,
      unitDurationMinutes: 90,
      note: "peau sensible",
    },
    {
      id: "l2",
      label: "Invitée",
      quantity: 3,
      unitPriceCents: 6_500,
      unitDurationMinutes: 45,
    },
  ],
  discountPercent: 10,
  depositMode: "arrhes",
  depositPercent: 30,
  validDays: 14,
  currency: "EUR",
  notes: "Sonner chez Camille",
  ...over,
});

async function salon(label: string) {
  const owner = await createProfessional(label);
  const business = await createBusiness(owner.userId);
  const create = (
    over: Partial<GroupQuoteDraft> = {},
    requestId = randomUUID(),
  ) =>
    createGroupQuote(owner.client, business.id, {
      requestId,
      draft: draft(over),
    });
  return { owner, business, create };
}

const row = async (id: string) =>
  (await db.query("select * from private.group_quotes where id = $1", [id]))
    .rows[0];

describe("group quotes against the real database", () => {
  it("computes the totals the screen shows, and stores no token", async () => {
    const { create, owner, business } = await salon("quote-create");
    const { quote, token } = await create();
    const { totalPeopleOrUnits, ...totals } = computeGroupQuoteTotals(draft());
    expect(totalPeopleOrUnits).toBe(4);
    expect(quote).toMatchObject({ status: "sent", draft: draft(), totals });
    expect(JSON.stringify(await row(quote.id))).not.toContain(token);
    expect(await listGroupQuotes(owner.client, business.id)).toEqual([quote]);
  });

  it("a replayed creation keeps one quote, and its new link works", async () => {
    const { create, owner, business } = await salon("quote-replay");
    const requestId = randomUUID();
    const first = await create({}, requestId);
    const second = await create({}, requestId);
    expect(second.quote.id).toBe(first.quote.id);
    expect(await listGroupQuotes(owner.client, business.id)).toHaveLength(1);
    expect((await getPublicGroupQuote(admin, second.token)).id).toBe(
      first.quote.id,
    );
    await expect(getPublicGroupQuote(admin, first.token)).rejects.toMatchObject(
      { code: "not_found" },
    );
  });

  it.each([
    [
      "a missing quantity",
      { lines: [{ ...draft().lines[0], quantity: undefined }] },
      "lines",
    ],
    [
      "a null price",
      { lines: [{ ...draft().lines[0], unitPriceCents: null }] },
      "lines",
    ],
    [
      "a decimal price",
      { lines: [{ ...draft().lines[0], unitPriceCents: 10.5 }] },
      "lines",
    ],
    [
      "a price as text",
      { lines: [{ ...draft().lines[0], unitPriceCents: "10" }] },
      "lines",
    ],
    ["a line that is not an object", { lines: [3] }, "lines"],
    ["no line", { lines: [] }, "lines"],
    ["a discount above 90", { discountPercent: 91 }, "discountPercent"],
    ["a deposit under 5", { depositPercent: 4 }, "depositPercent"],
    ["61 days", { validDays: 61 }, "validDays"],
    ["an empty title", { title: "  " }, "title"],
    [
      "a total above a million",
      {
        lines: Array.from({ length: 3 }, (_, i) => ({
          ...draft().lines[0],
          id: `l${i}`,
          quantity: 50,
          unitPriceCents: 10_000_000,
        })),
      },
      "lines",
    ],
  ])("refuses %s", async (_, over, hint) => {
    const { owner, business } = await salon("quote-invalid");
    const { error } = await rpc(owner.client, "create_group_quote", {
      p_business_id: business.id,
      p_request_id: randomUUID(),
      p_token_hash: "a".repeat(64),
      p_draft: { ...draft(), ...over },
    });
    expect(error).toMatchObject({ code: "22023", hint });
  });

  it("keeps businesses apart, and the public functions to the server", async () => {
    const mine = await salon("quote-mine");
    const other = await salon("quote-other");
    const { quote } = await mine.create();
    const service = await createService(other.business.id);
    const client = await createClientRecord(
      other.business.id,
      `c-${randomUUID()}@client.test`,
    );
    await expect(
      mine.create({
        lines: [{ ...draft().lines[0]!, serviceId: service }],
      }),
    ).rejects.toMatchObject({ code: "service_not_found" });
    await expect(mine.create({ clientId: client })).rejects.toMatchObject({
      code: "client_not_found",
    });
    await expect(
      listGroupQuotes(other.owner.client, mine.business.id),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      revokeGroupQuote(other.owner.client, other.business.id, quote.id),
    ).rejects.toMatchObject({ code: "not_found" });
    for (const caller of [anonClient(), mine.owner.client]) {
      for (const [name, args] of [
        ["get_public_group_quote", { p_token_hash: "a".repeat(64) }],
        [
          "accept_group_quote",
          { p_token_hash: "a".repeat(64), p_client_ip: null },
        ],
        ["group_quote_claim_acceptance", { p_quote_id: quote.id }],
        ["group_quotes_purge", {}],
      ] as const) {
        expect((await rpc(caller, name, args)).error?.code).toBe("42501");
      }
    }
  });

  it("is accepted once, tells the pro once, and can no longer be withdrawn", async () => {
    const { create, owner, business } = await salon("quote-accept");
    const client = await createClientRecord(
      business.id,
      `c-${randomUUID()}@client.test`,
    );
    const { quote, token } = await create({ clientId: client });
    const ip = randomIp();
    const answers = await Promise.all([
      acceptPublicGroupQuote(admin, token, ip),
      acceptPublicGroupQuote(admin, token, ip),
    ]);
    expect(answers.map((a) => a.status)).toEqual(["accepted", "accepted"]);
    expect(answers[0]!.acceptedAt).toBe(answers[1]!.acceptedAt);
    expect(answers[0]!.draft).not.toHaveProperty("clientId");
    expect((await getPublicGroupQuote(admin, token)).draft).not.toHaveProperty(
      "clientId",
    );
    await expect(
      revokeGroupQuote(owner.client, business.id, quote.id),
    ).rejects.toMatchObject({ code: "invalid_status_transition" });

    const claim = () =>
      rpc(admin, "group_quote_claim_acceptance", { p_quote_id: quote.id });
    const [a, b] = await Promise.all([claim(), claim()]);
    const rows = [...(a.data as object[]), ...(b.data as object[])] as {
      claimed_at: string;
      email: string;
    }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]!.email).toBe(
      (
        await db.query("select email from auth.users where id = $1", [
          owner.userId,
        ])
      ).rows[0].email,
    );
    const settle = (sent: boolean, at: string) =>
      rpc(admin, "group_quote_settle_acceptance", {
        p_quote_id: quote.id,
        p_claimed_at: at,
        p_sent: sent,
      });
    expect((await settle(false, rows[0]!.claimed_at)).data).toBe(true);
    const again = (await claim()).data as { claimed_at: string }[];
    expect(again).toHaveLength(1);
    expect((await settle(true, again[0]!.claimed_at)).data).toBe(true);
    expect((await claim()).data).toEqual([]);
  });

  it("refuses a withdrawn or expired quote, counting refusals in the hourly limit", async () => {
    const { create, owner, business } = await salon("quote-refuse");
    const withdrawn = await create();
    await revokeGroupQuote(owner.client, business.id, withdrawn.quote.id);
    const expired = await create();
    await db.query(
      "update private.group_quotes set expires_at = now() - interval '1 minute' where id = $1",
      [expired.quote.id],
    );
    const ip = randomIp();
    await expect(
      acceptPublicGroupQuote(admin, withdrawn.token, ip),
    ).rejects.toMatchObject({ code: "invalid_status_transition" });
    await expect(
      acceptPublicGroupQuote(admin, expired.token, ip),
    ).rejects.toMatchObject({ code: "quote_expired" });
    expect((await getPublicGroupQuote(admin, expired.token)).status).toBe(
      "expired",
    );
    for (let i = 0; i < 18; i += 1) {
      await expect(
        acceptPublicGroupQuote(admin, "b".repeat(64), ip),
      ).rejects.toMatchObject({ code: "not_found" });
    }
    const valid = await create();
    await expect(
      acceptPublicGroupQuote(admin, valid.token, ip),
    ).rejects.toMatchObject({ code: "rate_limited" });
    expect(
      (await acceptPublicGroupQuote(admin, valid.token, randomIp())).status,
    ).toBe("accepted");
  });

  it("erasing the customer clears her quotes, amounts kept, and only hers", async () => {
    const { create, owner, business } = await salon("quote-erase");
    const client = await createClientRecord(
      business.id,
      `c-${randomUUID()}@client.test`,
    );
    const waiting = await create({ clientId: client });
    const accepted = await create({ clientId: client });
    const unlinked = await create();
    await acceptPublicGroupQuote(admin, accepted.token, randomIp());
    const { version } = (
      await db.query("select version from public.clients where id = $1", [
        client,
      ])
    ).rows[0];
    const erased = await rpc(owner.client, "privacy_erase_client", {
      p_business_id: business.id,
      p_client_id: client,
      p_expected_version: version,
    });
    expect(erased.error).toBeNull();
    for (const [{ quote }, status] of [
      [waiting, "revoked"],
      [accepted, "accepted"],
    ] as const) {
      const after = await row(quote.id);
      expect(after).toMatchObject({
        status,
        client_name: "",
        location_note: "",
        notes: "",
        total_cents: String(quote.totals.totalCents),
      });
      expect(after.erased_at).not.toBeNull();
      expect(JSON.stringify(after.lines)).not.toContain("peau sensible");
      expect(after.lines).toHaveLength(2);
    }
    expect((await row(unlinked.quote.id)).client_name).toBe("Camille");
    await expect(create({ clientId: client })).rejects.toMatchObject({
      code: "client_erased",
    });

    const one = await rpc(owner.client, "erase_group_quote_personal_data", {
      p_business_id: business.id,
      p_quote_id: unlinked.quote.id,
    });
    expect(one.data).toMatchObject({
      status: "revoked",
      draft: { clientName: "" },
    });
  });

  it("purges expired and withdrawn quotes after 12 months, never accepted ones", async () => {
    const { create, owner, business } = await salon("quote-purge");
    const ids: Record<string, string> = {};
    for (const name of ["expired", "revoked", "accepted", "recent"]) {
      const { quote, token } = await create();
      ids[name] = quote.id;
      if (name === "revoked") {
        await revokeGroupQuote(owner.client, business.id, quote.id);
      }
      if (name === "accepted") {
        await acceptPublicGroupQuote(admin, token, randomIp());
      }
      await db.query(
        `update private.group_quotes set
           expires_at = expires_at - $2::interval,
           revoked_at = revoked_at - $2::interval,
           accepted_at = accepted_at - $2::interval
         where id = $1`,
        [quote.id, name === "recent" ? "360 days" : "400 days"],
      );
    }
    expect((await rpc(admin, "group_quotes_purge", {})).error).toBeNull();
    const left = await db.query(
      "select id from private.group_quotes where business_id = $1",
      [business.id],
    );
    expect(left.rows.map((r) => r.id).sort()).toEqual(
      [ids.accepted, ids.recent].sort(),
    );
  });
});
