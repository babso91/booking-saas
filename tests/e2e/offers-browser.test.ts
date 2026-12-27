import { expect, it } from "vitest";

import {
  addDays,
  businessToday,
  dayLabel,
} from "@/features/public-booking/client/business-time";

import { capture } from "./support/capture";
import {
  expectAccessible,
  hydrated,
  noSideScroll,
  signedInPage,
} from "./support/ecrin";
import { behindIngress } from "./support/ingress";
import { APP, Browser, db, professionalWithVisit } from "./support/studio";

// A code, from the pro's room to a booking at the reduced price, with the
// real PostgreSQL; then stopped, and refused to the next person.

it("launches a code, the shared link books at its price, a stopped one is refused", async () => {
  const pro = await professionalWithVisit("Noor", "Sacha");
  const { rows } = await db.query<{ slug: string }>(
    "select slug from public.businesses where id = $1",
    [pro.businessId],
  );
  const slug = rows[0]!.slug;
  await db.query("delete from public.business_hours where business_id = $1", [
    pro.businessId,
  ]);
  await db.query(
    `insert into public.business_hours (business_id, weekday, starts_at, ends_at)
     select $1, day, '09:00', '19:00' from generate_series(0, 6) day`,
    [pro.businessId],
  );

  const { page, errors } = await signedInPage(pro.browser, {
    phone: true,
    width: 390,
    height: 844,
  });
  await page.goto(`${APP}/app/offers`);
  await (
    await hydrated(page.getByRole("button", { name: /BIENVENUE/ }))
  ).click();
  await page.getByRole("button", { name: "Activer ce code" }).click();
  await page.getByText(/Ton code marche/).waitFor();
  expect(await noSideScroll(page)).toBe(true);
  await expectAccessible(page, "offres et codes");
  await capture(page, "offre lancée");

  // Someone who received the link: the code is already there.
  const visitor = await signedInPage(new Browser(), {
    appearance: null,
    phone: true,
    width: 390,
    height: 844,
  });
  await behindIngress(visitor.page.context(), "203.0.113.91");
  const review = async (email: string) => {
    const tab = visitor.page;
    await tab.goto(`${APP}/b/${slug}?code=BIENVENUE`);
    await tab.getByRole("button", { name: /Rehaussement de cils/ }).click();
    // Tomorrow: late in the day, today has no slot left.
    const tomorrow = dayLabel(addDays(businessToday("Europe/Paris"), 1));
    await tab
      .getByRole("button", { name: new RegExp(`, ${tomorrow}$`) })
      .click();
    const slots = tab.getByRole("list", { name: `Créneaux du ${tomorrow}` });
    await slots.waitFor();
    await slots.getByRole("button").first().click();
    await tab.getByLabel(/^Prénom/).fill("Inès");
    await tab.getByLabel(/^Email/).fill(email);
    await tab.getByRole("button", { name: "Continuer" }).click();
    await tab.getByRole("heading", { name: "Vérifiez et confirmez" }).waitFor();
    return tab;
  };
  const tab = await review(`ines-${slug}@client.test.local`);
  await tab.getByText("Code BIENVENUE appliqué").waitFor();
  await tab.getByText(/^50,00\s€$/).waitFor();
  expect(await noSideScroll(tab)).toBe(true);
  await expectAccessible(tab, "prix réduit avant de confirmer");
  await capture(tab, "code appliqué");
  await tab.getByRole("button", { name: /Confirmer la réservation/ }).click();
  await tab.getByRole("heading", { name: "Rendez-vous confirmé" }).waitFor();
  await tab
    .getByText(/^50,00\s€$/)
    .first()
    .waitFor();
  await capture(tab, "réservé au prix réduit");
  const booked = await db.query<{ price: number; used: number }>(
    `select a.price_cents_snapshot as price, p.quota_used as used
     from public.appointments a
     join private.promotions p on p.business_id = a.business_id
     where a.business_id = $1 and a.client_email_snapshot like 'ines-%'`,
    [pro.businessId],
  );
  expect(booked.rows).toEqual([{ price: 5000, used: 1 }]);

  // Stopped: her page says so for good, and the next person pays the price.
  await page.reload();
  await (
    await hydrated(page.getByRole("button", { name: "Mettre en pause" }))
  ).click();
  await page.getByRole("button", { name: "Relancer" }).waitFor();
  await review(`lea-${slug}@client.test.local`);
  await tab.getByLabel("Votre code").waitFor();
  await tab
    .getByText(/^60,00\s€$/)
    .first()
    .waitFor();
  expect(await tab.getByText(/^50,00\s€$/).count()).toBe(0);
  await capture(tab, "code refusé");

  expect(errors).toEqual([]);
  expect(visitor.errors).toEqual([]);
  await visitor.page.context().close();
  await page.context().close();
});
