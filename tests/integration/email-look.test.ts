import { randomUUID } from "node:crypto";

import sharp from "sharp";
import { beforeAll, expect, it } from "vitest";

import { GET as readImage } from "@/app/api/email-images/[id]/route";
import { createPublicBooking } from "@/features/appointments/data/public-booking";
import { createPublicBookingSchema } from "@/features/appointments/schemas/public-booking";
import { runEmailOutbox } from "@/features/notifications/data/worker";
import {
  getEmailLook,
  readEmailLook,
  setEmailLook,
  type EmailLookToSend,
} from "@/features/notifications/look/data";
import { EMAIL_LOOK } from "@/features/notifications/look/fixture";
import {
  addEmailImage,
  purgeEmailImages,
} from "@/features/notifications/look/images";
import type {
  EmailImageKind,
  EmailLook,
} from "@/features/notifications/look/schemas";
import { renderEmail } from "@/features/notifications/templates/render";
import { MemoryTransport } from "@/features/notifications/transport/memory";
import { zonedLocalToUtc } from "@/lib/time/zoned";

import {
  anonClient,
  bookingClient,
  createBusiness,
  createProfessional,
  createService,
  dateInDays,
  db,
  env,
  everyDay,
  randomIp,
  setWeeklyHours,
} from "./support/fixtures";

// The look of her emails (docs/EMAIL_LOOK_CONTRACT.md) against the real
// database, storage and worker, with an in-memory transport.

const APP_URL = "http://localhost:3000";
const admin = bookingClient();

beforeAll(() => {
  process.env.NEXT_PUBLIC_APP_URL = APP_URL;
  process.env.NEXT_PUBLIC_SUPABASE_URL = env.apiUrl;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = env.anonKey;
  process.env.SUPABASE_SERVICE_ROLE_KEY = env.serviceRoleKey;
});

async function shop(label: string) {
  const owner = await createProfessional(label);
  const business = await createBusiness(owner.userId, {
    settings: {
      minimum_booking_notice_minutes: 0,
      maximum_booking_advance_days: 60,
    },
  });
  return {
    owner,
    business,
    save: (look: EmailLook | null, expectedVersion: number) =>
      setEmailLook(owner.client, business.id, { look, expectedVersion }),
    add: async (kind: EmailImageKind = "still") =>
      addEmailImage(owner.client, admin, business.id, kind, await png()),
  };
}

const png = () =>
  sharp({
    create: { width: 60, height: 20, channels: 4, background: "#102030" },
  })
    .png()
    .toBuffer();

const withImages = (images: Partial<EmailLook["images"]>): EmailLook => ({
  ...EMAIL_LOOK,
  images: { ...EMAIL_LOOK.images, ...images },
});

const get = (id: string) =>
  readImage(new Request(`${APP_URL}/api/email-images/${id}`), {
    params: Promise.resolve({ id }),
  });

const age = (id: string, days: number) =>
  db.query(
    "update private.email_images set unused_since = now() - make_interval(days => $2) where id = $1",
    [id, days],
  );

it("is versioned, retried without harm, and goes back to the default model", async () => {
  const { owner, business, save } = await shop("email-look");
  expect(await getEmailLook(owner.client, business.id)).toEqual({
    look: null,
    version: 0,
  });
  expect(await save(EMAIL_LOOK, 0)).toEqual({ look: EMAIL_LOOK, version: 1 });
  expect((await save(EMAIL_LOOK, 0)).version).toBe(1);
  await expect(
    save({ ...EMAIL_LOOK, style: "lettre" }, 0),
  ).rejects.toMatchObject({ code: "version_conflict" });
  expect(await save(null, 1)).toEqual({ look: null, version: 2 });
});

it("belongs to those who run the business", async () => {
  const mine = await shop("email-look-mine");
  const other = await shop("email-look-other");
  const practitioner = await createProfessional("email-look-practitioner");
  await db.query(
    "insert into public.business_members (business_id, user_id, role) values ($1, $2, 'practitioner')",
    [mine.business.id, practitioner.userId],
  );
  for (const client of [other.owner.client, practitioner.client]) {
    const forbidden = { code: "forbidden" };
    await expect(getEmailLook(client, mine.business.id)).rejects.toMatchObject(
      forbidden,
    );
    await expect(
      setEmailLook(client, mine.business.id, {
        look: EMAIL_LOOK,
        expectedVersion: 0,
      }),
    ).rejects.toMatchObject(forbidden);
    await expect(
      addEmailImage(client, admin, mine.business.id, "still", await png()),
    ).rejects.toMatchObject(forbidden);
  }
  // The senders' and the cleanup's functions are the server's only.
  for (const client of [mine.owner.client, anonClient()]) {
    expect(
      (
        await client.rpc("email_look_to_send", {
          p_business_id: mine.business.id,
        })
      ).error?.code,
    ).toBe("42501");
    expect(
      (await client.rpc("email_images_to_purge", { p_limit: 1 })).error?.code,
    ).toBe("42501");
    expect(
      (await client.rpc("email_images_purged", { p_ids: [] })).error?.code,
    ).toBe("42501");
  }
});

it("takes only its own images, in their own place", async () => {
  const mine = await shop("email-images");
  const other = await shop("email-images-other");
  const still = await mine.add();
  const refused = { code: "email_image_unavailable" };
  await expect(
    mine.save(withImages({ still: await other.add() }), 0),
  ).rejects.toMatchObject(refused);
  await expect(
    mine.save(withImages({ motif: still }), 0),
  ).rejects.toMatchObject(refused);
  await expect(
    mine.save(withImages({ still: randomUUID() }), 0),
  ).rejects.toMatchObject(refused);

  expect((await mine.save(withImages({ still }), 0)).version).toBe(1);
  // The same image again, another sentence.
  expect(
    (await mine.save({ ...withImages({ still }), signature: "Lou" }, 1))
      .version,
  ).toBe(2);

  const answer = await get(still);
  expect(answer.status).toBe(200);
  expect(answer.headers.get("content-type")).toBe("image/png");
  expect(answer.headers.get("cache-control")).toContain("immutable");
  expect(Buffer.from(await answer.arrayBuffer())).toEqual(await png());
  expect((await get(randomUUID())).status).toBe(404);
  expect((await get("../secret")).status).toBe(404);
});

it("keeps the file closed to anyone who goes to the storage directly", async () => {
  const { owner, add } = await shop("email-images-closed");
  const id = await add();
  for (const client of [owner.client, anonClient()]) {
    const bucket = client.storage.from("email-images");
    expect((await bucket.download(id)).data).toBeNull();
    expect((await bucket.list()).data ?? []).toEqual([]);
    expect(
      (await bucket.upload(randomUUID(), await png())).error,
    ).not.toBeNull();
  }
});

it("an email already sent keeps its image for twelve months", async () => {
  const { business, save, add } = await shop("email-images-purge");
  const [first, second, never] = [await add(), await add(), await add()];
  await save(withImages({ still: first }), 0);
  await save(withImages({ still: second }), 1);

  await age(first, 300);
  await age(never, 2);
  await purgeEmailImages(admin);
  expect((await get(first)).status).toBe(200);
  expect((await get(second)).status).toBe(200);
  expect((await get(never)).status).toBe(404);

  await age(first, 370);
  await purgeEmailImages(admin);
  expect((await get(first)).status).toBe(404);

  // The business is gone: so are its images.
  await db.query("delete from public.businesses where id = $1", [business.id]);
  await purgeEmailImages(admin);
  expect((await get(second)).status).toBe(404);
  const { rowCount } = await db.query(
    "select 1 from private.email_images where id = any ($1)",
    [[first, second, never]],
  );
  expect(rowCount).toBe(0);
});

it("an image being deleted can no longer be chosen", async () => {
  const { save, add } = await shop("email-images-race");
  const still = await add();
  await db.query(
    "update private.email_images set purging = true where id = $1",
    [still],
  );
  await expect(save(withImages({ still }), 0)).rejects.toMatchObject({
    code: "email_image_unavailable",
  });
});

it("fifty images a day, even all at once", async () => {
  const { owner, business } = await shop("email-images-cap");
  const answers = await Promise.all(
    Array.from({ length: 55 }, () =>
      owner.client.rpc("email_image_add", {
        p_business_id: business.id,
        p_kind: "still",
      }),
    ),
  );
  expect(answers.filter((answer) => !answer.error)).toHaveLength(50);
  expect(
    answers.filter((answer) => answer.error?.message === "rate_limited"),
  ).toHaveLength(5);
});

it("reaches the email with full addresses, and never holds it back", async () => {
  const { business, save, add } = await shop("email-look-send");
  const service = await createService(business.id, { name: "Coupe" });
  await setWeeklyHours(business.id, everyDay(["08:00", "20:00"]));
  const still = await add();
  await save(withImages({ still }), 0);

  const seen: (EmailLookToSend | null | undefined)[] = [];
  const send = async (hour: string, look?: typeof readEmailLook) => {
    await createPublicBooking(
      admin,
      createPublicBookingSchema.parse({
        slug: business.slug,
        serviceId: service,
        startsAt: zonedLocalToUtc(
          `${dateInDays(3)}T${hour}`,
          business.timezone,
        ).toISOString(),
        firstName: "Léa",
        email: `lea-${randomUUID().slice(0, 6)}@example.test`,
        requestId: randomUUID(),
      }),
      randomIp(),
    );
    return runEmailOutbox(
      {
        admin,
        transport: new MemoryTransport(),
        from: "Higani <reservations@example.test>",
        appUrl: APP_URL,
        render: (email, options) => {
          seen.push(options.look);
          return renderEmail(email, options);
        },
        look,
      },
      { businessId: business.id },
    );
  };

  expect(await send("10:00")).toMatchObject({ sent: 1 });
  expect(seen[0]?.images.still).toBe(`${APP_URL}/api/email-images/${still}`);
  expect(seen[0]?.phrases.confirmation).toBe(EMAIL_LOOK.phrases.confirmation);

  // A look this version cannot read: the default model.
  await db.query(
    `update private.email_looks set look = '{"v": 9}' where business_id = $1`,
    [business.id],
  );
  expect(await send("12:00")).toMatchObject({ sent: 1 });
  expect(seen[1]).toBeNull();

  expect(
    await send("14:00", () => Promise.reject(new Error("down"))),
  ).toMatchObject({ sent: 1, failed: 0 });
  expect(seen[2]).toBeNull();
});

it("is found from a waiting list offer", async () => {
  const { business, save } = await shop("email-look-offer");
  const service = await createService(business.id, { name: "Coupe" });
  await save(EMAIL_LOOK, 0);
  const { rows } = await db.query<{ id: string }>(
    `with r as (
       insert into private.waitlist_requests (business_id, service_id, windows, any_time,
         first_name, email, active_until, confirm_token_hash, confirm_expires_at,
         request_id, fingerprint, network_key)
       values ($1, $2, '[]', true, 'Léa', 'lea@example.test', now() + interval '1 day',
         $3, now(), gen_random_uuid(), 'f', 'n') returning id, business_id)
     insert into private.waitlist_offers (business_id, waitlist_request_id, starts_at, ends_at,
       price_cents, duration_minutes, currency, expires_at, token_hash)
     select business_id, id, now() + interval '1 day', now() + interval '25 hours',
       100, 60, 'EUR', now() + interval '1 hour', $3 from r returning id`,
    [business.id, service, randomUUID()],
  );
  const look = await readEmailLook(admin, { offerId: rows[0]!.id }, APP_URL);
  expect(look?.signature).toBe("Nour");
  expect(
    await readEmailLook(admin, { offerId: randomUUID() }, APP_URL),
  ).toBeNull();
});

it("a logo removed since leaves the look without it", async () => {
  const { owner, business, save } = await shop("email-look-logo");
  const { rows } = await db.query<{ id: string }>(
    `insert into public.site_assets (business_id, status, content_type, byte_size, width, height)
     values ($1, 'ready', 'image/png', 1000, 480, 480) returning id`,
    [business.id],
  );
  const logo = rows[0]!.id;
  const card = (id: string) => ({
    ...EMAIL_LOOK,
    card: { ...EMAIL_LOOK.card, logo: id },
  });
  await expect(save(card(randomUUID()), 0)).rejects.toMatchObject({
    code: "site_asset_unavailable",
  });
  expect((await save(card(logo), 0)).look?.card.logo).toBe(logo);
  await db.query("delete from public.site_assets where id = $1", [logo]);
  expect(
    (await getEmailLook(owner.client, business.id)).look?.card.logo,
  ).toBeNull();
});
