import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { sampleSite } from "@/features/experience/fixtures/sample-sites";
import { fromLabel, nextLabel } from "@/features/experience/next-slot";
import { dayLabel } from "@/features/public-booking/client/business-time";

import { capture } from "./support/capture";
import { expectAccessible, noSideScroll, signedInPage } from "./support/ecrin";
import { behindIngress } from "./support/ingress";
import { APP, Browser, db, professionalWithVisit } from "./support/studio";

// Her published mini-site on the public page, against PostgreSQL: the
// version published (never the draft), her real catalogue, and the real
// booking opening from it. Written through the database functions of
// docs/SITE_PUBLISHING_CONTRACT.md (save_site_draft, publish_site), as her
// studio will.

const VARIANTS = [
  {
    name: "phone 390, Mila",
    width: 390,
    phone: true,
    reduced: false,
    universe: "mila" as const,
  },
  {
    name: "phone 320, Alma, less motion",
    width: 320,
    phone: true,
    reduced: true,
    universe: "alma" as const,
  },
  {
    name: "computer, Nail Lab",
    width: 1280,
    phone: false,
    reduced: false,
    universe: "nail-lab" as const,
  },
];

async function saveDraft(
  businessId: string,
  actor: string,
  revision: number,
  name: string,
  universe: "mila" | "alma" | "nail-lab",
) {
  const config = sampleSite(universe);
  const { rows } = await db.query<{ revision: number }>(
    "select public.save_site_draft($1, $2, $3, 1, $4::jsonb) as revision",
    [
      businessId,
      actor,
      revision,
      JSON.stringify({ ...config, brand: { ...config.brand, name } }),
    ],
  );
  return rows[0]!.revision;
}

describe.each(VARIANTS)(
  "her mini-site — $name",
  ({ name, width, phone, reduced, universe }) => {
    it("the published version, her catalogue, the real booking; never the draft", async () => {
      const pro = await professionalWithVisit("Mila", "Lou");
      const actor = pro.browser.member!.userId;
      const { rows } = await db.query<{ slug: string }>(
        "select slug from public.businesses where id = $1",
        [pro.businessId],
      );
      const slug = rows[0]!.slug;

      const revision = await saveDraft(
        pro.businessId,
        actor,
        0,
        "Studio Lumière",
        universe,
      );
      await db.query("select * from public.publish_site($1, $2, $3)", [
        pro.businessId,
        actor,
        revision,
      ]);
      // A newer draft, never published: her clients never see it.
      await saveDraft(
        pro.businessId,
        actor,
        revision,
        "Brouillon secret",
        universe,
      );

      const { page, errors } = await signedInPage(new Browser(), {
        appearance: null,
        width,
        height: 860,
        phone,
      });
      // Every console error counts: a hydration mismatch is one.
      const consoleErrors: string[] = [];
      page.on("console", (message) => {
        if (message.type() === "error") consoleErrors.push(message.text());
      });
      if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(`${APP}/b/${slug}`);
      await page.getByText("Studio Lumière").first().waitFor();
      expect(await page.getByText("Brouillon secret").count()).toBe(0);
      // Her real service, from her catalogue (get_public_catalog).
      await page.getByText("Rehaussement de cils").first().waitFor();
      // No photo yet: drawn in her universe's colours, never a broken image.
      expect(await page.locator("img").count()).toBe(0);
      expect(await page.locator("[data-no-photo]").count()).toBeGreaterThan(0);
      expect(await noSideScroll(page)).toBe(true);
      await expectAccessible(page, "mini-site");
      await capture(page, `mini-site ${name}`);

      // The real booking, from her site.
      await page
        .locator("[data-header-action]")
        .getByRole("button", { name: "Réserver" })
        .click();
      const sheet = page.getByRole("dialog", {
        name: "Réserver chez Studio Lumière",
      });
      await sheet
        .getByRole("heading", { name: "Choisissez une prestation" })
        .waitFor();
      await sheet
        .getByRole("button", { name: /Rehaussement de cils/ })
        .waitFor();
      await capture(page, `mini-site ${name} booking`);
      await page.keyboard.press("Escape");
      await sheet.waitFor({ state: "detached" });

      expect(errors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });
  },
);

// Higani points 5 and 17: her practical infos, her usual hours read from
// her schedule, the index straight to them, and an empty gallery left out.
describe("her practical infos and the index", () => {
  it("phone 390: the index leads to her infos; her hours are her schedule's", async () => {
    const pro = await professionalWithVisit("Mila", "Lou");
    const actor = pro.browser.member!.userId;
    const { rows } = await db.query<{ slug: string }>(
      "select slug from public.businesses where id = $1",
      [pro.businessId],
    );
    const slug = rows[0]!.slug;
    await db.query("delete from public.business_hours where business_id = $1", [
      pro.businessId,
    ]);
    for (const [weekday, startsAt, endsAt] of [
      [1, "09:00", "12:30"],
      [1, "14:00", "19:00"],
      [6, "10:00", "17:00"],
    ] as const) {
      await db.query(
        `insert into public.business_hours (business_id, weekday, starts_at, ends_at)
         values ($1, $2, $3, $4)`,
        [pro.businessId, weekday, startsAt, endsAt],
      );
    }
    const config = sampleSite("mila");
    expect(config.content.works).toEqual([]);
    const { rows: saved } = await db.query<{ revision: number }>(
      "select public.save_site_draft($1, $2, 0, 1, $3::jsonb) as revision",
      [
        pro.businessId,
        actor,
        JSON.stringify({
          ...config,
          brand: { ...config.brand, name: "Studio Lumière" },
          practical: {
            address: "12 rue Mercière, 69002 Lyon",
            area: "",
            access: "Code 4B12, 2e étage.",
            instructions: "Venir démaquillée.",
            payment: "CB, espèces",
            accessibility: "",
            phone: "04 78 00 00 00",
            email: "",
            showHours: true,
          },
        }),
      ],
    );
    await db.query("select * from public.publish_site($1, $2, $3)", [
      pro.businessId,
      actor,
      saved[0]!.revision,
    ]);

    const { page, errors } = await signedInPage(new Browser(), {
      appearance: null,
      width: 390,
      height: 844,
      phone: true,
    });
    const consoleErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`${APP}/b/${slug}`);
    await page.getByText("Studio Lumière").first().waitFor();
    // No work published yet: no empty "Réalisations 00".
    expect(await page.getByText("Réalisations").count()).toBe(0);

    await page.getByRole("button", { name: "Sommaire" }).click();
    const index = page.getByRole("dialog", { name: "Sommaire" });
    await index.getByRole("button", { name: "Infos pratiques" }).waitFor();
    expect(
      await index.getByRole("button", { name: "Réalisations" }).count(),
    ).toBe(0);
    await expectAccessible(page, "mini-site index");
    await capture(page, "mini-site index 390");
    await index.getByRole("button", { name: "Infos pratiques" }).click();
    await index.waitFor({ state: "detached" });
    await page.waitForFunction(() => document.activeElement?.id === "infos");

    const infos = page.locator("#infos");
    await infos.getByText("Horaires habituels").first().waitFor();
    // Her schedule's ranges, a lunch break included; closed days said.
    const monday = infos.getByRole("row", { name: /Lundi/ });
    expect(await monday.textContent()).toContain("9 h – 12 h 30, 14 h – 19 h");
    expect(
      await infos.getByRole("row", { name: /Mardi/ }).textContent(),
    ).toContain("Fermé");
    await infos.getByText("Code 4B12, 2e étage.").waitFor();
    expect(
      await infos
        .getByRole("link", { name: "04 78 00 00 00" })
        .getAttribute("href"),
    ).toBe("tel:0478000000");
    expect(
      await infos
        .getByRole("link", { name: /Itinéraire/ })
        .getAttribute("target"),
    ).toBe("_blank");
    expect(await noSideScroll(page)).toBe(true);
    await expectAccessible(page, "mini-site practical");
    await capture(page, "mini-site practical 390");

    // Her link when shared, and her page for search engines (Higani 26,
    // 27): her name alone, what she does, never indexed on a test server,
    // her published practical infos as schema.org data.
    const head = await page.evaluate(() => {
      const meta = (selector: string) =>
        document.querySelector(selector)?.getAttribute("content") ?? null;
      const data = document.querySelector('script[type="application/ld+json"]');
      return {
        title: document.title,
        description: meta('meta[name="description"]'),
        robots: meta('meta[name="robots"]'),
        image: meta('meta[property="og:image"]'),
        data: JSON.parse(data?.textContent ?? "null"),
      };
    });
    expect(head.title).toBe("Studio Lumière");
    expect(head.description).toMatch(/^Cils & regard/);
    expect(head.robots).toBe("noindex");
    expect(head.data).toMatchObject({
      "@type": "LocalBusiness",
      name: "Studio Lumière",
      address: "12 rue Mercière, 69002 Lyon",
      telephone: "04 78 00 00 00",
    });
    expect(head.data.openingHoursSpecification).toHaveLength(3);
    // A JPEG every messenger reads, at the size they expect.
    const shared = new URL(head.image!);
    const preview = await page.request.get(
      `${APP}${shared.pathname}${shared.search}`,
    );
    expect(preview.status()).toBe(200);
    expect(preview.headers()["content-type"]).toBe("image/jpeg");
    const picture = await sharp(await preview.body()).metadata();
    expect([picture.width, picture.height]).toEqual([1200, 630]);

    expect(errors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});

// Higani points 36 and 37: a long catalogue (eight services and more) on her
// published site. Two close services read together, a search by name or
// category on her site and in the booking it opens.
describe("her long catalogue", () => {
  it("phone 320: two close services open together; found by name or category", async () => {
    const pro = await professionalWithVisit("Mila", "Lou");
    const actor = pro.browser.member!.userId;
    const { rows } = await db.query<{ slug: string }>(
      "select slug from public.businesses where id = $1",
      [pro.businessId],
    );
    const slug = rows[0]!.slug;
    const { rows: category } = await db.query<{ id: string }>(
      `insert into public.service_categories (business_id, name)
       values ($1, 'Sourcils') returning id`,
      [pro.businessId],
    );
    // With the seed's "Rehaussement de cils": nine services.
    for (const [index, name, description, inCategory] of [
      [1, "Volume russe", "Dense et léger, effet œil de biche.", false],
      [2, "Volume mixte", "Entre naturel et dense.", false],
      [3, "Teinture des cils", null, false],
      [4, "Restructuration", null, true],
      [5, "Brow lift", "Tenue 6 à 8 semaines.", true],
      [6, "Épilation", null, true],
      [7, "Soin hydratant", null, false],
      [8, "Soin anti-âge", null, false],
    ] as const) {
      await db.query(
        `insert into public.services
           (business_id, name, description, duration_minutes, price_cents,
            display_order, category_id)
         values ($1, $2, $3, 60, 5000, $4, $5)`,
        [
          pro.businessId,
          name,
          description,
          index,
          inCategory ? category[0]!.id : null,
        ],
      );
    }
    const revision = await saveDraft(
      pro.businessId,
      actor,
      0,
      // One word wider than a phone, in its footer's size.
      "Institut Anticonstitutionnellement",
      "mila",
    );
    await db.query("select * from public.publish_site($1, $2, $3)", [
      pro.businessId,
      actor,
      revision,
    ]);

    const { page, errors } = await signedInPage(new Browser(), {
      appearance: null,
      width: 320,
      height: 760,
      phone: true,
    });
    const consoleErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`${APP}/b/${slug}`);
    const scene = page.locator("[data-booking-scene]");
    await scene.getByText("Volume mixte").waitFor();

    // Point 36: opening the second does not close the first.
    const row = (name: string) =>
      scene.getByRole("button", { name: new RegExp(name) });
    await row("Volume russe").click();
    await row("Volume mixte").click();
    expect(await row("Volume russe").getAttribute("aria-expanded")).toBe(
      "true",
    );
    expect(await row("Volume mixte").getAttribute("aria-expanded")).toBe(
      "true",
    );
    await scene.getByText("Dense et léger, effet œil de biche.").waitFor();
    await scene.getByText("Entre naturel et dense.").waitFor();

    // Point 37: by category, then by name; nothing found is said.
    const search = scene.getByRole("searchbox", {
      name: "Rechercher une prestation",
    });
    await search.fill("sourcils");
    await scene.getByText("3 prestations").waitFor();
    await scene.getByText("Brow lift").waitFor();
    expect(await scene.getByText("Volume russe").count()).toBe(0);
    await search.fill("rehauss");
    await scene.getByText("1 prestation").waitFor();
    await search.fill("brushing");
    await scene
      .getByText("Aucune prestation ne correspond à « brushing »")
      .waitFor();
    await scene.getByRole("button", { name: "Effacer la recherche" }).click();
    await scene.getByText("Soin anti-âge").waitFor();
    expect(await noSideScroll(page)).toBe(true);
    await expectAccessible(page, "mini-site long catalogue");
    await capture(page, "mini-site long catalogue 320");

    // The booking it opens: searched too, the service found is booked.
    await page
      .locator("[data-header-action]")
      .getByRole("button", { name: "Réserver" })
      .click();
    const sheet = page.getByRole("dialog", {
      name: "Réserver chez Institut Anticonstitutionnellement",
    });
    await sheet
      .getByRole("heading", { name: "Choisissez une prestation" })
      .waitFor();
    await sheet
      .getByRole("searchbox", { name: "Rechercher une prestation" })
      .fill("brow");
    await sheet.getByText("1 prestation").waitFor();
    await expectAccessible(page, "booking long catalogue");
    await sheet.getByRole("button", { name: /Brow lift/ }).click();
    await sheet
      .getByRole("heading", { name: "Choisissez un créneau" })
      .waitFor();

    expect(errors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});

// Her name may hold one long word: whole on the cover, never widening the
// page, on a narrow phone and on one held sideways.
describe("a long word in her name", () => {
  it.each(["mila", "alma", "nail-lab"] as const)("%s", async (universe) => {
    const pro = await professionalWithVisit("Mila", "Lou");
    const actor = pro.browser.member!.userId;
    const { rows } = await db.query<{ slug: string }>(
      "select slug from public.businesses where id = $1",
      [pro.businessId],
    );
    const revision = await saveDraft(
      pro.businessId,
      actor,
      0,
      "Institut Anticonstitutionnellement",
      universe,
    );
    await db.query("select * from public.publish_site($1, $2, $3)", [
      pro.businessId,
      actor,
      revision,
    ]);
    const { page, errors } = await signedInPage(new Browser(), {
      appearance: null,
      width: 320,
      height: 568,
      phone: true,
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const [width, height] of [
      [320, 568],
      [667, 375],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(`${APP}/b/${rows[0]!.slug}`);
      const book = page
        .locator("[data-header-action]")
        .getByRole("button", { name: "Réserver" });
      await book.waitFor();
      expect(await noSideScroll(page), `${width}`).toBe(true);
      // Nail Lab's cover runs her name across on purpose.
      if (universe !== "nail-lab") {
        const box = await page
          .getByRole("heading", { level: 1 })
          .getByText(/Anticonstitutionnellement/)
          .last()
          .boundingBox();
        expect(box!.x, `${width}`).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width, `${width}`).toBeLessThanOrEqual(width);
        expect(box!.y, `${width}`).toBeGreaterThanOrEqual(0);
      }
      // Booking stays within reach.
      const button = (await book.boundingBox())!;
      expect(button.x + button.width, `${width}`).toBeLessThanOrEqual(width);
    }
    expect(errors).toEqual([]);
  });
});

// Higani point 2: her next availability on her site, read from her real
// schedule by get_public_next_slots (Cloud, #127); the booking opens on
// that day.
describe("her next availability", () => {
  it("phone 390: said on her service and in the booking bar; the booking opens on that day", async () => {
    const pro = await professionalWithVisit("Mila", "Lou");
    const actor = pro.browser.member!.userId;
    const { rows } = await db.query<{ slug: string }>(
      "select slug from public.businesses where id = $1",
      [pro.businessId],
    );
    const slug = rows[0]!.slug;
    await db.query("delete from public.business_hours where business_id = $1", [
      pro.businessId,
    ]);
    for (const weekday of [1, 2, 3, 4, 5, 6]) {
      await db.query(
        `insert into public.business_hours (business_id, weekday, starts_at, ends_at)
         values ($1, $2, '09:00', '19:00')`,
        [pro.businessId, weekday],
      );
    }
    const revision = await saveDraft(
      pro.businessId,
      actor,
      0,
      "Studio Lumière",
      "mila",
    );
    await db.query("select * from public.publish_site($1, $2, $3)", [
      pro.businessId,
      actor,
      revision,
    ]);
    // What her schedule really offers next, and her today (Europe/Paris).
    const { rows: next } = await db.query<{ local: string; today: string }>(
      `select local_starts_at as local,
              (now() at time zone 'Europe/Paris')::date::text as today
         from public.get_public_next_slots($1)
        where local_starts_at is not null
        order by starts_at
        limit 1`,
      [slug],
    );
    const { local, today } = next[0]!;

    const { page, errors } = await signedInPage(new Browser(), {
      appearance: null,
      width: 390,
      height: 844,
      phone: true,
    });
    const consoleErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`${APP}/b/${slug}`);
    await page.getByText("Studio Lumière").first().waitFor();

    // Her booking bar: her next availability, whatever the service.
    await page.getByText(fromLabel(local, today)).waitFor();
    // Her service, once open: its own next slot.
    const scene = page.locator("[data-booking-scene]");
    await scene.getByRole("button", { name: /Rehaussement de cils/ }).click();
    await scene
      .getByText(`Prochaine dispo · ${nextLabel(local, today)}`)
      .waitFor();
    await expectAccessible(page, "mini-site next availability");
    await capture(page, "mini-site next availability 390");

    // Booked from there: the slots of that day are the ones read.
    const day = local.slice(0, 10);
    const read = page.waitForRequest(
      (request) =>
        request.url().includes("/availability") &&
        new URL(request.url()).searchParams.get("date") === day,
    );
    await scene.getByRole("button", { name: /Réserver ce soin/ }).click();
    await read;
    await page
      .getByRole("dialog", { name: "Réserver chez Studio Lumière" })
      .getByRole("heading", { name: "Choisissez un créneau" })
      .waitFor();

    expect(errors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});

// Higani point 60: a day without a slot offers her next real one.
describe("her next opening (point 60)", () => {
  it("phone 390: an empty today says so and offers her next slot; the button opens that day", async () => {
    const pro = await professionalWithVisit("Mila", "Lou");
    const actor = pro.browser.member!.userId;
    const { rows } = await db.query<{ slug: string }>(
      "select slug from public.businesses where id = $1",
      [pro.businessId],
    );
    const slug = rows[0]!.slug;
    // One weekday only, three days after today (Europe/Paris): today is closed.
    const { rows: days } = await db.query<{
      today: string;
      open: string;
      weekday: number;
    }>(
      `select (now() at time zone 'Europe/Paris')::date::text as today,
              ((now() at time zone 'Europe/Paris')::date + 3)::text as open,
              extract(dow from (now() at time zone 'Europe/Paris')::date + 3)::int as weekday`,
    );
    const { today, open, weekday } = days[0]!;
    await db.query("delete from public.business_hours where business_id = $1", [
      pro.businessId,
    ]);
    await db.query(
      `insert into public.business_hours (business_id, weekday, starts_at, ends_at)
       values ($1, $2, '09:00', '19:00')`,
      [pro.businessId, weekday],
    );
    const revision = await saveDraft(
      pro.businessId,
      actor,
      0,
      "Studio Lumière",
      "mila",
    );
    await db.query("select * from public.publish_site($1, $2, $3)", [
      pro.businessId,
      actor,
      revision,
    ]);

    const { page, errors } = await signedInPage(new Browser(), {
      appearance: null,
      width: 390,
      height: 844,
      phone: true,
    });
    const consoleErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`${APP}/b/${slug}`);
    await page.getByText("Studio Lumière").first().waitFor();

    const scene = page.locator("[data-booking-scene]");
    await scene.getByRole("button", { name: /Rehaussement de cils/ }).click();
    await scene.getByRole("button", { name: /Réserver ce soin/ }).click();
    const dialog = page.getByRole("dialog", {
      name: "Réserver chez Studio Lumière",
    });
    await dialog
      .getByRole("heading", { name: "Choisissez un créneau" })
      .waitFor();

    // The sheet opens on her next availability (point 2): go back to today.
    await dialog.getByRole("button", { name: dayLabel(today) }).click();

    await dialog.getByText("Aucun créneau disponible ce jour-là.").waitFor();
    const next = dialog.getByRole("button", {
      name: new RegExp(
        `^Prochain créneau : ${dayLabel(open)} à \\d{2}:\\d{2}$`,
      ),
    });
    await next.waitFor();
    expect(await next.innerText()).toBe(
      `Prochain créneau : ${dayLabel(open)} à 09:00`,
    );
    await expectAccessible(page, "booking next opening");
    expect(await noSideScroll(page)).toBe(true);
    await capture(page, "p60-next-opening-390");

    // Tapped: that day's slots are offered.
    await next.click();
    await dialog.getByText("Aucun créneau disponible ce jour-là.").waitFor({
      state: "detached",
    });
    await dialog
      .getByRole("button", { name: new RegExp(`${dayLabel(open)} à 09:00`) })
      .first()
      .waitFor();

    expect(errors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});

// Higani point 6: her conditions are on her site, and read before she commits.
describe("her conditions before booking (point 6)", () => {
  it("phone 390: her infos list them; the last step reads them above the confirm button", async () => {
    const pro = await professionalWithVisit("Mila", "Lou");
    const actor = pro.browser.member!.userId;
    const { rows } = await db.query<{ slug: string }>(
      "select slug from public.businesses where id = $1",
      [pro.businessId],
    );
    const slug = rows[0]!.slug;
    await db.query(
      "update public.businesses set cancellation_policy = $2 where id = $1",
      [pro.businessId, "Gratuite jusqu’à 24 h avant."],
    );
    await db.query("delete from public.business_hours where business_id = $1", [
      pro.businessId,
    ]);
    for (const weekday of [0, 1, 2, 3, 4, 5, 6]) {
      await db.query(
        `insert into public.business_hours (business_id, weekday, starts_at, ends_at)
         values ($1, $2, '09:00', '19:00')`,
        [pro.businessId, weekday],
      );
    }
    const config = sampleSite("mila");
    const { rows: saved } = await db.query<{ revision: number }>(
      "select public.save_site_draft($1, $2, 0, 1, $3::jsonb) as revision",
      [
        pro.businessId,
        actor,
        JSON.stringify({
          ...config,
          brand: { ...config.brand, name: "Studio Lumière" },
          practical: {
            address: "12 rue Mercière, 69002 Lyon",
            area: "",
            access: "",
            instructions: "Venir démaquillée.",
            payment: "",
            accessibility: "",
            phone: "",
            email: "",
            showHours: false,
            lateness: "Au-delà de 15 minutes, la séance est raccourcie.",
            noShow: "Prévenez-moi au plus tôt si vous ne pouvez pas venir.",
            companions: "Un accompagnant maximum, sans enfant en bas âge.",
          },
        }),
      ],
    );
    await db.query("select * from public.publish_site($1, $2, $3)", [
      pro.businessId,
      actor,
      saved[0]!.revision,
    ]);

    const { page, errors } = await signedInPage(new Browser(), {
      appearance: null,
      width: 390,
      height: 844,
      phone: true,
    });
    const consoleErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    // The last step asks the price of this slot: only behind the ingress.
    await behindIngress(page.context(), "203.0.113.90");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`${APP}/b/${slug}`);
    await page.getByText("Studio Lumière").first().waitFor();

    const infos = page.locator("#infos");
    await infos.getByText("Retard", { exact: true }).waitFor();
    await infos.getByText("Rendez-vous manqué", { exact: true }).waitFor();
    await infos.getByText("Accompagnants", { exact: true }).waitFor();
    await infos
      .getByText("Prévenez-moi au plus tôt si vous ne pouvez pas venir.")
      .waitFor();

    const scene = page.locator("[data-booking-scene]");
    await scene.getByRole("button", { name: /Rehaussement de cils/ }).click();
    await scene.getByRole("button", { name: /Réserver ce soin/ }).click();
    const sheet = page.getByRole("dialog", {
      name: "Réserver chez Studio Lumière",
    });
    await sheet
      .getByRole("heading", { name: "Choisissez un créneau" })
      .waitFor();
    // The sheet opens on her next availability: its slots are listed.
    const slots = sheet.getByRole("list", { name: /^Créneaux du / });
    await slots.waitFor();
    await slots.getByRole("button").first().click();

    await sheet.getByRole("heading", { name: "Vos coordonnées" }).waitFor();
    await sheet.getByLabel(/^Prénom/).fill("Inès");
    await sheet.getByLabel(/^Email/).fill(`ines-${slug}@client.test.local`);
    await sheet.getByRole("button", { name: "Continuer" }).click();
    await sheet
      .getByRole("heading", { name: "Vérifiez et confirmez" })
      .waitFor();

    const region = sheet.getByRole("region", {
      name: "À savoir avant de confirmer",
    });
    await region.waitFor();
    expect(await region.locator("dt").allInnerTexts()).toEqual([
      "Annulation",
      "Retard",
      "Rendez-vous manqué",
      "Accompagnants",
      "Avant de venir",
    ]);
    await region.getByText("Gratuite jusqu’à 24 h avant.").waitFor();
    await region.getByText("Venir démaquillée.").waitFor();
    const confirm = sheet.getByRole("button", {
      name: /Confirmer la réservation/,
    });
    await confirm.scrollIntoViewIfNeeded();
    // Above the button, never after it.
    const regionBox = (await region.boundingBox())!;
    const confirmBox = (await confirm.boundingBox())!;
    expect(regionBox.y).toBeLessThan(confirmBox.y);

    expect(await noSideScroll(page)).toBe(true);
    await expectAccessible(page, "booking conditions");
    await capture(page, "p6-conditions-390");

    expect(errors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});

// Higani points 3 and 4: her channels and her links elsewhere, at the foot of
// her page and in her menu. Unreadable entries are left off.
describe("her links and contact (points 3, 4)", () => {
  it("phone 390: channels and links at the foot and in the menu; the unreadable one left off", async () => {
    const pro = await professionalWithVisit("Mila", "Lou");
    const actor = pro.browser.member!.userId;
    const { rows } = await db.query<{ slug: string }>(
      "select slug from public.businesses where id = $1",
      [pro.businessId],
    );
    const slug = rows[0]!.slug;
    const config = sampleSite("mila");
    const { rows: saved } = await db.query<{ revision: number }>(
      "select public.save_site_draft($1, $2, 0, 1, $3::jsonb) as revision",
      [
        pro.businessId,
        actor,
        JSON.stringify({
          ...config,
          brand: { ...config.brand, name: "Studio Lumière" },
          practical: {
            address: "12 rue Mercière, 69002 Lyon",
            area: "",
            access: "",
            instructions: "",
            payment: "",
            accessibility: "",
            phone: "04 78 00 00 00",
            email: "mila@studio-lumiere.fr",
            whatsapp: "+33 6 12 34 56 78",
            showHours: false,
          },
          links: [
            { network: "instagram", url: "@studio.mila" },
            { network: "website", url: "pas un lien" },
            { network: "website", url: "studio-mila.fr" },
          ],
        }),
      ],
    );
    await db.query("select * from public.publish_site($1, $2, $3)", [
      pro.businessId,
      actor,
      saved[0]!.revision,
    ]);

    const { page, errors } = await signedInPage(new Browser(), {
      appearance: null,
      width: 390,
      height: 844,
      phone: true,
    });
    const consoleErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`${APP}/b/${slug}`);
    await page.getByText("Studio Lumière").first().waitFor();

    const footer = page.locator("footer");
    await footer.scrollIntoViewIfNeeded();
    const contact = footer.getByRole("list", { name: "Contact" });
    await contact.waitFor();
    const channels = contact.getByRole("link");
    expect(await channels.count()).toBe(3);
    expect(
      await channels.evaluateAll((all) =>
        all.map((a) => (a as HTMLAnchorElement).getAttribute("href")),
      ),
    ).toEqual([
      "tel:0478000000",
      "https://wa.me/33612345678",
      "mailto:mila@studio-lumiere.fr",
    ]);

    const networks = footer.getByRole("list", { name: "Réseaux et liens" });
    const items = networks.getByRole("link");
    expect(await items.count()).toBe(2);
    expect(
      await items.evaluateAll((all) =>
        all.map((a) => ({
          text: (a.textContent ?? "").trim(),
          href: (a as HTMLAnchorElement).href,
          target: (a as HTMLAnchorElement).target,
        })),
      ),
    ).toEqual([
      {
        text: "Instagram",
        href: "https://www.instagram.com/studio.mila",
        target: "_blank",
      },
      { text: "Site web", href: "https://studio-mila.fr/", target: "_blank" },
    ]);
    expect(await page.getByText("pas un lien").count()).toBe(0);

    // The booking bar never hides them.
    const last = (await networks.boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual(844);
    await capture(page, "p3-4-reach-390");

    // The same channels in her menu.
    await page.getByRole("button", { name: "Sommaire" }).click();
    const index = page.getByRole("dialog", { name: "Sommaire" });
    const menuContact = index.getByRole("list", { name: "Contact" });
    await menuContact.waitFor();
    expect(await menuContact.getByRole("link").count()).toBe(3);
    expect(
      await index
        .getByRole("list", { name: "Réseaux et liens" })
        .getByRole("link")
        .count(),
    ).toBe(2);

    expect(await noSideScroll(page)).toBe(true);
    await expectAccessible(page, "links and contact");

    expect(errors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});

// Higani points 16, 18 and 19: her informative sections, her long texts
// folded, the booking bar that never breaks its words nor hides what a
// keyboard reaches, and a booking left in progress offered back.
describe("her page, the essentials first (points 16, 18, 19)", () => {
  const practical = {
    address: "12 rue Mercière, 69002 Lyon",
    area: "",
    access: "Code 4B12, 2e étage.",
    instructions: "Venir démaquillée.",
    payment: "CB, espèces",
    accessibility: "",
    phone: "04 78 00 00 00",
    email: "",
    showHours: false,
  };

  /** A published site of hers, over her whole week open. */
  async function publishedSite(extra: Record<string, unknown> = {}) {
    const pro = await professionalWithVisit("Mila", "Lou");
    const actor = pro.browser.member!.userId;
    const { rows } = await db.query<{ slug: string }>(
      "select slug from public.businesses where id = $1",
      [pro.businessId],
    );
    const slug = rows[0]!.slug;
    await db.query("delete from public.business_hours where business_id = $1", [
      pro.businessId,
    ]);
    for (let weekday = 0; weekday < 7; weekday += 1)
      await db.query(
        `insert into public.business_hours (business_id, weekday, starts_at, ends_at)
         values ($1, $2, '09:00', '19:00')`,
        [pro.businessId, weekday],
      );
    const config = sampleSite("mila");
    const { rows: saved } = await db.query<{ revision: number }>(
      "select public.save_site_draft($1, $2, 0, 1, $3::jsonb) as revision",
      [
        pro.businessId,
        actor,
        JSON.stringify({
          ...config,
          brand: { ...config.brand, name: "Studio Lumière" },
          practical,
          ...extra,
        }),
      ],
    );
    await db.query("select * from public.publish_site($1, $2, $3)", [
      pro.businessId,
      actor,
      saved[0]!.revision,
    ]);
    return { pro, slug };
  }

  async function open(slug: string, width: number, height = 844) {
    const { page, errors } = await signedInPage(new Browser(), {
      appearance: null,
      width,
      height,
      phone: true,
    });
    const consoleErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`${APP}/b/${slug}`);
    await page.getByText("Studio Lumière").first().waitFor();
    return { page, errors, consoleErrors };
  }

  const longText = Array.from(
    { length: 9 },
    (_, line) =>
      `Étape ${line + 1} : une consigne assez détaillée pour occuper la ligne.`,
  ).join("\n");

  it("phone 390 and 320: her complete section, folded and menu-reachable; the empty one absent; Contact before Accès", async () => {
    const { slug } = await publishedSite({
      infoSections: [
        { id: "avant", title: "Avant votre rendez-vous", text: longText },
        { id: "vide", title: "Questions fréquentes", text: "" },
      ],
    });
    const { page, errors, consoleErrors } = await open(slug, 390);

    const section = page.locator("#section-avant");
    await section.waitFor();
    await section
      .getByRole("heading", { level: 2, name: "Avant votre rendez-vous" })
      .waitFor();
    // The empty one never reaches her clients, nor her menu.
    expect(await page.getByText("Questions fréquentes").count()).toBe(0);
    expect(await page.locator("#section-vide").count()).toBe(0);

    // Her line breaks are kept, the whole text stays in the page.
    const paragraph = section.locator("p").filter({ hasText: "Étape 1" });
    expect(
      await paragraph.evaluate((node) => getComputedStyle(node).whiteSpace),
    ).toBe("pre-line");
    expect(await paragraph.textContent()).toBe(longText);

    // Point 18: folded, then read whole, then folded again.
    const more = section.getByRole("button", { name: "Lire la suite" });
    await more.scrollIntoViewIfNeeded();
    expect(await more.getAttribute("aria-expanded")).toBe("false");
    expect(await more.getAttribute("aria-controls")).toBe(
      await paragraph.getAttribute("id"),
    );
    const folded = (await paragraph.boundingBox())!.height;
    await more.click();
    const less = section.getByRole("button", { name: "Réduire" });
    expect(await less.getAttribute("aria-expanded")).toBe("true");
    expect((await paragraph.boundingBox())!.height).toBeGreaterThan(folded);
    await less.click();
    await section.getByRole("button", { name: "Lire la suite" }).waitFor();
    expect(
      await section
        .getByRole("button", { name: "Lire la suite" })
        .getAttribute("aria-expanded"),
    ).toBe("false");
    expect((await paragraph.boundingBox())!.height).toBe(folded);

    // The menu lists it, and going there lands on it.
    await page.getByRole("button", { name: "Sommaire" }).click();
    const index = page.getByRole("dialog", { name: "Sommaire" });
    await index
      .getByRole("button", { name: "Avant votre rendez-vous" })
      .click();
    await index.waitFor({ state: "detached" });
    await page.waitForFunction(
      () => document.activeElement?.id === "section-avant",
    );
    expect(
      await section.evaluate((node) => node.getBoundingClientRect().top),
    ).toBeLessThan(200);

    // Point 18: where, when and how to reach her first; Contact before Accès.
    const labels = await page.locator("#infos dt").allInnerTexts();
    expect(labels.map((label) => label.trim().toLowerCase())).toEqual([
      "adresse",
      "contact",
      "accès",
      "avant de venir",
      "paiement",
    ]);
    // Her section comes after her scenes and before her practical infos.
    const kinds = await page
      .locator("main > [data-site-section]")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("data-site-section")),
      );
    expect(kinds.indexOf("info")).toBeGreaterThan(kinds.indexOf("services"));
    expect(kinds.indexOf("info")).toBe(kinds.indexOf("practical") - 1);

    expect(await noSideScroll(page)).toBe(true);
    await expectAccessible(page, "her informative section");
    await capture(page, "p16-section-390");

    // 320: no horizontal scroll, still accessible.
    await page.setViewportSize({ width: 320, height: 760 });
    await section.scrollIntoViewIfNeeded();
    expect(await noSideScroll(page)).toBe(true);
    await expectAccessible(page, "her informative section 320");
    await capture(page, "p16-section-320");

    expect(errors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  it("phone 390 and 320, Mila's bar: « Réserver » on one line; a link the keyboard reaches is never under it", async () => {
    const { pro, slug } = await publishedSite();
    const { rows: next } = await db.query<{ local: string; today: string }>(
      `select local_starts_at as local,
              (now() at time zone 'Europe/Paris')::date::text as today
         from public.get_public_next_slots($1)
        where local_starts_at is not null
        order by starts_at
        limit 1`,
      [slug],
    );
    expect(pro.businessId).toBeTruthy();
    const { page, errors, consoleErrors } = await open(slug, 390);
    const bar = page.locator("[data-quick-book] button");
    await bar.waitFor();
    // The next availability is said in the bar.
    const soon = fromLabel(next[0]!.local, next[0]!.today);
    await bar.getByText(soon).waitFor();

    const lines = (text: string) =>
      bar
        .getByText(text, { exact: true })
        .first()
        .evaluate((node) => {
          const range = document.createRange();
          range.selectNodeContents(node);
          // One rectangle per line of text: a word broken in two has two.
          const tops = new Set(
            [...range.getClientRects()].map((rect) => Math.round(rect.top)),
          );
          return tops.size;
        });
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await lines("Réserver"), `at ${width}`).toBe(1);
      expect(await noSideScroll(page)).toBe(true);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await capture(page, "p19-bar-390");

    // Focus not obscured (WCAG 2.4.11): a footer link scrolled under the
    // bar is brought clear of it by the Tab that reaches it.
    const call = page.locator("footer").getByRole("link", { name: /Appeler/ });
    await call.waitFor();
    await page.evaluate(() => {
      const link = document.querySelector<HTMLElement>("footer a")!;
      const bottom = link.getBoundingClientRect().bottom + window.scrollY;
      window.scrollTo(0, bottom - window.innerHeight + 20);
    });
    await bar.waitFor();
    // The link sits under the bar, visible only through it.
    const hiddenBefore = await page.evaluate(() => {
      const link = document.querySelector("footer a")!.getBoundingClientRect();
      const barTop = document
        .querySelector("[data-quick-book] button")!
        .getBoundingClientRect().top;
      return link.bottom > barTop;
    });
    expect(hiddenBefore).toBe(true);
    await page.evaluate(() => {
      const tabbable = [
        ...document.querySelectorAll<HTMLElement>(
          "a[href], button:not([disabled]), [tabindex]:not([tabindex='-1'])",
        ),
      ];
      const link = document.querySelector("footer a")!;
      tabbable[tabbable.indexOf(link as HTMLElement) - 1]!.focus({
        preventScroll: true,
      });
    });
    await page.keyboard.press("Tab");
    await page.waitForFunction(
      () => document.activeElement === document.querySelector("footer a"),
    );
    // Let the focus scroll settle.
    await page.waitForTimeout(300);
    const clear = await page.evaluate(() => {
      const link = document.activeElement!.getBoundingClientRect();
      const barTop = document
        .querySelector("[data-quick-book] button")!
        .getBoundingClientRect().top;
      return { linkBottom: link.bottom, barTop };
    });
    expect(clear.linkBottom).toBeLessThanOrEqual(clear.barTop);
    await capture(page, "p19-focus-390");

    expect(errors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  it("phone 390: a booking left in progress is offered back, and reopens where she was", async () => {
    const { slug } = await publishedSite();
    const { page, errors, consoleErrors } = await open(slug, 390);
    const bar = page.locator("[data-quick-book] button");
    await bar.waitFor();
    await bar.getByText("Réserver", { exact: true }).waitFor();

    await page
      .locator("[data-header-action]")
      .getByRole("button", { name: "Réserver" })
      .click();
    const sheet = page.getByRole("dialog", {
      name: "Réserver chez Studio Lumière",
    });
    await sheet
      .getByRole("heading", { name: "Choisissez une prestation" })
      .waitFor();
    await sheet.getByRole("button", { name: /Rehaussement de cils/ }).click();
    await sheet
      .getByRole("heading", { name: "Choisissez un créneau" })
      .waitFor();
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });

    // Offered back, with the service's name.
    await bar.getByText("Reprendre ma réservation").waitFor();
    await bar.getByText("Rehaussement de cils").waitFor();
    // The header's chip is unchanged.
    await page
      .locator("[data-header-action]")
      .getByRole("button", { name: "Réserver", exact: true })
      .waitFor();
    await capture(page, "p19-resume-390");

    await bar.click();
    await sheet.waitFor();
    await sheet
      .getByRole("heading", { name: "Choisissez un créneau" })
      .waitFor();
    expect(await noSideScroll(page)).toBe(true);

    expect(errors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
