import sharp from "sharp";
import { expect, it } from "vitest";

import {
  addDays,
  businessToday,
  dayLabel,
} from "@/features/public-booking/client/business-time";

import { everyDay, setWeeklyHours } from "../integration/support/fixtures";
import { capture } from "./support/capture";
import {
  expectAccessible,
  hydrated,
  noSideScroll,
  signedInPage,
  look,
} from "./support/ecrin";
import { behindIngress } from "./support/ingress";
import { APP, Browser, db, professionalWithVisit } from "./support/studio";

// A service approved first, against PostgreSQL and the photos' storage: its
// setting, two people asking for the same time, her answers in « À valider ».

// As the national address service answers (never called here).
const home = {
  label: "1 Rue de Test 75011 Paris",
  street: "1 Rue de Test",
  postalCode: "75011",
  city: "Paris",
  lat: 48.86,
  lng: 2.38,
  score: 1,
};
const tomorrow = addDays(businessToday("Europe/Paris"), 1);

it("asked with photos, held, accepted or declined by her", async () => {
  const pro = await professionalWithVisit("Nour", "Lou");
  const slug = pro.clientEmail.split("@")[0]!;
  await setWeeklyHours(pro.businessId, everyDay(["08:00", "20:00"]));
  await db.query(
    "insert into public.business_travel_settings (business_id, enabled, travel_fee_cents) values ($1, true, 1000)",
    [pro.businessId],
  );
  const setting = async () =>
    (
      await db.query(
        `select requires_approval, photo_prompt from public.services where business_id = $1`,
        [pro.businessId],
      )
    ).rows[0];

  // Her setting.
  const { page: staff, errors } = await signedInPage(pro.browser, {
    appearance: look("studio"),
    width: 390,
    height: 844,
    phone: true,
  });
  await staff.goto(`${APP}/app/services`);
  await (
    await hydrated(
      staff.getByRole("button", { name: "Rehaussement de cils", exact: true }),
    )
  ).click();
  await staff
    .getByRole("switch", { name: /^Valider les demandes de Rehaussement/ })
    .click();
  await staff
    .getByRole("switch", { name: /^Proposer d’envoyer des photos/ })
    .click();
  await staff.getByLabel(/^Ce que tu veux voir/).fill("De près et de loin.");
  await staff.getByRole("button", { name: "Enregistrer" }).click();
  await expect
    .poll(setting)
    .toEqual({ requires_approval: true, photo_prompt: "De près et de loin." });

  const guest = async (address: string) => {
    const { page, errors } = await signedInPage(new Browser(), {
      appearance: null,
      width: 390,
      height: 844,
      phone: true,
    });
    await behindIngress(page.context(), address);
    const times = page
      .getByRole("list", { name: `Créneaux du ${dayLabel(tomorrow)}` })
      .getByRole("button");
    const next = () => page.getByRole("button", { name: "Continuer" }).click();
    const heading = (name: string) =>
      page.getByRole("heading", { name, exact: true }).waitFor();
    return {
      page,
      errors,
      times,
      next,
      heading,
      send: () => page.getByRole("button", { name: "Envoyer ma demande" }),
      async pick(time: string) {
        await page.goto(`${APP}/b/${slug}`);
        await (
          await hydrated(
            page.getByRole("button", { name: /Rehaussement de cils/ }),
          )
        ).click();
        await page
          .getByRole("button", { name: new RegExp(`, ${dayLabel(tomorrow)}$`) })
          .click();
        await times.filter({ hasText: time }).click();
      },
      async explain(words: string) {
        await heading("Votre demande");
        await page.getByLabel(/^Ce que vous souhaitez/).fill(words);
      },
      async contact(firstName: string) {
        await heading("Vos coordonnées");
        await page.getByLabel(/^Prénom/).fill(firstName);
        await page
          .getByLabel(/^Email/)
          .fill(`${slug}-${firstName[0]}@client.test.local`);
        await next();
        await heading("Vérifiez et envoyez");
      },
    };
  };

  // Two people reach the end with the same time: the first one holds it.
  const ines = await guest("203.0.113.71");
  const noah = await guest("203.0.113.72");
  await ines.pick("10:00");
  await ines.explain("Un effet naturel.");
  await ines.page.locator("input[type=file]").setInputFiles(
    await Promise.all(
      ["#c44", "#4a4", "#44c", "#cc4"].map(async (background, index) => ({
        name: `${index}.png`,
        mimeType: "image/png",
        buffer: await sharp({
          create: { width: 2400, height: 1800, channels: 3, background },
        })
          .png()
          .toBuffer(),
      })),
    ),
  );
  await ines.page.getByAltText("Votre photo 4").waitFor();
  await expectAccessible(ines.page, "her request");
  await capture(ines.page, "booking request brief");
  await ines.next();
  await ines.contact("Inès");
  await noah.pick("10:00");
  await noah.explain("");
  await noah.next();
  await noah.contact("Noah");
  await ines.send().click();
  await ines.heading("Demande envoyée");
  expect(await noSideScroll(ines.page)).toBe(true);
  await expectAccessible(ines.page, "request sent");
  await capture(ines.page, "booking request sent");
  await noah.send().click();
  await noah.heading("Choisissez un créneau");
  await capture(noah.page, "booking request taken");
  expect(await noah.times.filter({ hasText: "10:00" }).count()).toBe(0);

  // He takes another time, now at his place.
  await db.query(
    "update public.services set is_mobile = true where business_id = $1",
    [pro.businessId],
  );
  await noah.page.evaluate(() => sessionStorage.clear());
  await noah.page.route("**/api/public/address-search*", (route) =>
    route.fulfill({ json: { data: { suggestions: [home] } } }),
  );
  await noah.pick("16:00");
  await noah.page
    .getByRole("textbox", { name: "Votre adresse" })
    .fill("1 rue de Test");
  await noah.page.getByRole("option", { name: /1 Rue de Test/ }).click();
  await noah.next();
  await noah.explain("Chez moi, si possible.");
  await noah.next();
  await noah.contact("Noah");
  await capture(noah.page, "booking request home visit");
  await noah.send().click();
  await noah.heading("Demande envoyée");

  // Her day says so, and her room holds both.
  await staff.goto(`${APP}/app/today`);
  await staff.getByText("2 rendez-vous à valider").waitFor();
  await staff.getByRole("link", { name: "Répondre" }).click();
  const first = staff.getByRole("article", { name: "Inès" });
  const second = staff.getByRole("article", { name: "Noah" });
  await first.waitFor();
  expect(await noSideScroll(staff)).toBe(true);
  await expect
    .poll(() =>
      first
        .getByRole("img")
        .evaluateAll((all) =>
          (all as HTMLImageElement[]).map((one) => one.naturalWidth > 0),
        ),
    )
    .toEqual([true, true, true, true]);
  await second.getByText("+ 10 € de déplacement").waitFor();
  await second.getByText(`Chez la personne : ${home.label}`).waitFor();
  await expectAccessible(staff, "her requests");
  await capture(staff, "booking requests inbox");

  await first
    .getByRole("button", { name: "Baisser le prix ou changer la durée" })
    .click();
  await first.getByLabel("Prix (€)").fill("70");
  expect(
    await first.getByRole("button", { name: "Accepter" }).isDisabled(),
  ).toBe(true);
  await first.getByLabel("Prix (€)").fill("50");
  await first.getByRole("button", { name: "Accepter" }).click();
  await staff.getByText(/^C’est oui pour Inès/).waitFor();
  await second.getByRole("button", { name: "Refuser" }).click();
  await second.getByLabel(/^Un mot pour Noah/).fill("Trop loin pour moi.");
  await second.getByRole("button", { name: "Refuser la demande" }).click();
  await staff.getByText(/^C’est non pour Noah/).waitFor();
  await capture(staff, "booking requests answered");

  const { rows } = await db.query(
    `select r.status, r.decline_reason, r.travel, a.status as visit, a.price_cents_snapshot as price
       from public.booking_requests r left join public.appointments a on a.id = r.appointment_id
      where r.business_id = $1 order by r.requested_starts_at`,
    [pro.businessId],
  );
  expect(rows).toEqual([
    {
      status: "approved",
      decline_reason: null,
      travel: null,
      visit: "confirmed",
      price: 5000,
    },
    {
      status: "declined",
      decline_reason: "Trop loin pour moi.",
      travel: null,
      visit: null,
      price: null,
    },
  ]);
  await staff.getByRole("button", { name: /^Inès/ }).click();
  await staff.getByRole("link", { name: "Voir le rendez-vous" }).click();
  await staff.waitForURL(/rdv=/);
  expect([...errors, ...ines.errors, ...noah.errors]).toEqual([]);
}, 240_000);

it("one switch approves every service, from a mixed catalogue and back", async () => {
  const pro = await professionalWithVisit("Nour", "Lou");
  await db.query(
    `insert into public.services (business_id, name, duration_minutes, price_cents, requires_approval, active)
     values ($1, 'Retouche', 30, 2000, true, true), ($1, 'Séance rare', 60, 5000, false, false)`,
    [pro.businessId],
  );
  const settings = async () =>
    (
      await db.query<{ requires_approval: boolean }>(
        "select requires_approval from public.services where business_id = $1",
        [pro.businessId],
      )
    ).rows.map((row) => row.requires_approval);

  const { page, errors } = await signedInPage(pro.browser, {
    appearance: look("studio"),
    width: 390,
    height: 844,
    phone: true,
  });
  await page.goto(`${APP}/app/services`);
  const every = page.getByRole("switch", {
    name: "Valider tous mes rendez-vous",
  });
  await (await hydrated(every)).click();
  await page.getByText("Pour l’instant, 1 prestation sur 3.").waitFor();
  await page.getByRole("button", { name: "Tout valider moi-même" }).click();
  await expect.poll(settings).toEqual([true, true, true]);
  await page.reload();
  await expect.poll(() => every.isChecked()).toBe(true);

  await (await hydrated(every)).click();
  await expect.poll(settings).toEqual([false, false, false]);
  await page.reload();
  await page.getByText("Pour l’instant, ils sont confirmés").waitFor();
  expect(await every.isChecked()).toBe(false);
  expect(errors).toEqual([]);
});
