import { createHash, randomBytes, randomUUID } from "node:crypto";

import { NextRequest } from "next/server";
import sharp from "sharp";
import { beforeAll, expect, it } from "vitest";

import { GET as getCard } from "@/app/api/client-hub/businesses/[businessId]/loyalty/card/route";
import { GET as getLogo } from "@/app/api/client-hub/businesses/[businessId]/loyalty/card/logo/route";
import { sessionCookieName } from "@/features/client-hub/data/session";
import { getLoyaltyCard, setLoyaltyCard } from "@/features/loyalty/card/data";
import type { LoyaltyCardLook } from "@/features/loyalty/card/schemas";

import {
  bookingClient,
  createBusiness,
  createClientRecord,
  createProfessional,
  db,
  env,
} from "./support/fixtures";

// The loyalty card's look (docs/LOYALTY_CARD_CONTRACT.md) against the real
// database and storage.

const LOOK: LoyaltyCardLook = {
  v: 1,
  name: "Atelier Nord",
  letter: "AN",
  matter: "nacre",
  layout: "titre",
  font: "bodoni",
  base: "#102030",
  one: "#aabbcc",
  two: "#ddeeff",
  edge: "#000000",
  metal: "or",
  gild: true,
  motif: "logo",
  pattern: "aucun",
  size: 1,
  logo: null,
};

beforeAll(() => {
  process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
  process.env.NEXT_PUBLIC_SUPABASE_URL = env.apiUrl;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = env.anonKey;
  process.env.SUPABASE_SERVICE_ROLE_KEY = env.serviceRoleKey;
});

type Route = (
  request: NextRequest,
  ctx: { params: Promise<{ businessId: string }> },
) => Promise<Response>;

async function shop(label: string) {
  const owner = await createProfessional(label);
  return { owner, business: await createBusiness(owner.userId) };
}

/** A ready photo with its file, transparent. */
async function logoOf(businessId: string) {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.site_assets (business_id, status, content_type, byte_size, width, height)
     values ($1, 'ready', 'image/png', 1000, 480, 480) returning id`,
    [businessId],
  );
  const file = await sharp({
    create: {
      width: 480,
      height: 480,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .webp()
    .toBuffer();
  const { error } = await bookingClient()
    .storage.from("site-photos")
    .upload(`${businessId}/${rows[0]!.id}/w480.webp`, file, {
      contentType: "image/webp",
    });
  expect(error).toBeNull();
  return rows[0]!.id;
}

/** A customer signed in to her space: her cookie. */
async function hubSession(
  businessId: string,
  ownerId: string,
  clientId: string,
  email: string,
) {
  const token = randomBytes(32).toString("hex");
  await db.query(
    "insert into public.client_hub_access (business_id, client_id, email, granted_by) values ($1, $2, $3, $4)",
    [businessId, clientId, email, ownerId],
  );
  const { rows } = await db.query<{ id: string }>(
    `with acct as (insert into private.client_hub_accounts (email) values ($1) returning id)
     insert into private.client_hub_sessions (account_id, token_hash, created_at, expires_at, last_seen_at)
     select id, $2, now(), now() + interval '1 hour', now() from acct returning id`,
    [email, createHash("sha256").update(token).digest("hex")],
  );
  return `${sessionCookieName(rows[0]!.id)}=${token}`;
}

it("the owner's: versioned, retried without harm, back to the standard card", async () => {
  const { owner, business } = await shop("card-look");
  const save = (look: LoyaltyCardLook | null, expectedVersion: number) =>
    setLoyaltyCard(owner.client, business.id, { look, expectedVersion });
  expect(await getLoyaltyCard(owner.client, business.id)).toEqual({
    look: null,
    version: 0,
  });
  expect(await save(LOOK, 0)).toEqual({ look: LOOK, version: 1 });
  expect((await save(LOOK, 0)).version).toBe(1);
  await expect(save({ ...LOOK, size: 2 }, 0)).rejects.toMatchObject({
    code: "version_conflict",
  });
  expect(await save(null, 1)).toEqual({ look: null, version: 2 });
});

it("refuses another business, its logo, and anything too big or not a look", async () => {
  const mine = await shop("card-mine");
  const other = await shop("card-other");
  await expect(
    getLoyaltyCard(other.owner.client, mine.business.id),
  ).rejects.toMatchObject({ code: "forbidden" });
  await expect(
    setLoyaltyCard(other.owner.client, mine.business.id, {
      look: LOOK,
      expectedVersion: 0,
    }),
  ).rejects.toMatchObject({ code: "forbidden" });
  await expect(
    setLoyaltyCard(mine.owner.client, mine.business.id, {
      look: { ...LOOK, logo: await logoOf(other.business.id) },
      expectedVersion: 0,
    }),
  ).rejects.toMatchObject({ code: "site_asset_unavailable" });
  for (const look of ["x", [], { v: "x".repeat(2100) }]) {
    const { error } = await mine.owner.client.rpc("loyalty_set_card_look", {
      p_business_id: mine.business.id,
      p_look: look,
      p_expected_version: 0,
    });
    expect(error?.message).toBe("invalid_input");
  }
});

it("a customer sees her card and its logo in her own space only, site unpublished; without the logo once removed", async () => {
  const { owner, business } = await shop("card-hub");
  const stranger = await shop("card-hub-other");
  const logo = await logoOf(business.id);
  await setLoyaltyCard(owner.client, business.id, {
    look: { ...LOOK, logo },
    expectedVersion: 0,
  });
  const email = `card-${randomUUID().slice(0, 8)}@client.test`;
  const clientId = await createClientRecord(business.id, email, "Léa");
  const cookie = await hubSession(business.id, owner.userId, clientId, email);
  const get = async (route: Route, id: string, signedIn = true) =>
    route(
      new NextRequest("http://localhost:3000/x", {
        headers: signedIn ? { cookie } : {},
      }),
      { params: Promise.resolve({ businessId: id }) },
    );

  const card = await get(getCard, business.id);
  expect((await card.json()).data.look).toEqual({ ...LOOK, logo });
  const image = await get(getLogo, business.id);
  expect(image.status).toBe(200);
  expect(image.headers.get("cache-control")).toBe("no-store");
  const meta = await sharp(Buffer.from(await image.arrayBuffer())).metadata();
  expect(meta).toMatchObject({ format: "webp", hasAlpha: true });

  for (const route of [getCard, getLogo]) {
    expect((await get(route, stranger.business.id)).status).toBe(404);
    expect((await get(route, business.id, false)).status).toBe(401);
  }

  await db.query(
    "update public.site_assets set status = 'revoked', revoked_at = now(), revoked_reason = 'owner' where id = $1",
    [logo],
  );
  const after = await get(getCard, business.id);
  expect((await after.json()).data.look).toEqual(LOOK);
  expect((await get(getLogo, business.id)).status).toBe(404);
});
