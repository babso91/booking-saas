import { describe, expect, it } from "vitest";

import {
  addDays,
  businessToday,
  dayLabel,
} from "@/features/public-booking/client/business-time";
import { livingWorld, livingWorldIds } from "@/features/sites/living";

import { capture } from "./support/capture";
import { noSideScroll, signedInPage } from "./support/ecrin";
import { behindIngress } from "./support/ingress";
import { APP, Browser, db, professionalWithVisit } from "./support/studio";

// Each living universe, for real: chosen and set in the Studio, saved,
// published, then opened by a visitor who books on it. Against PostgreSQL.
describe.each(livingWorldIds.map((id, index) => ({ id, index })))(
  "living universe $id",
  ({ id, index }) => {
    const phone = index % 2 === 0;
    it("chosen, set, published, opened and booked", async () => {
      const pro = await professionalWithVisit("Nour", "Lou");
      await db.query(
        `insert into public.business_hours (business_id, weekday, starts_at, ends_at)
         select $1, day, '08:00', '20:00' from generate_series(0, 6) day
         where not exists (select 1 from public.business_hours h
                            where h.business_id = $1 and h.weekday = day)`,
        [pro.businessId],
      );
      const { rows } = await db.query<{ slug: string }>(
        "select slug from public.businesses where id = $1",
        [pro.businessId],
      );
      const slug = rows[0]!.slug;

      // Her Studio.
      const { page, errors } = await signedInPage(pro.browser, {
        appearance: null,
        width: phone ? 390 : 1280,
        height: 860,
        phone,
      });
      await page.goto(`${APP}/app/site`);
      await page.getByRole("button", { name: "Univers", exact: true }).click();
      const picker = page.getByRole("region", { name: "Univers vivants" });
      const { label, options } = livingWorld(id);
      await picker
        .getByRole("button", { name: new RegExp(`^${label}`) })
        .click();
      const [key, option] = Object.entries(options)[0]!;
      const [choice, choiceLabel] = option.choices[1]!;
      await picker.getByText(choiceLabel, { exact: true }).first().click();
      await expect
        .poll(
          async () =>
            (
              await db.query<{ living: unknown }>(
                "select draft_config->'living' as living from public.sites where business_id = $1",
                [pro.businessId],
              )
            ).rows[0]?.living,
          { timeout: 15_000 },
        )
        .toMatchObject({ world: id, options: { [key]: choice } });
      await page.getByRole("button", { name: "Publier" }).click();
      await page.getByText("En ligne · version 1").waitFor();
      expect(errors).toEqual([]);
      await page.close();

      // Her page, as a visitor.
      const { page: visitor, errors: broken } = await signedInPage(
        new Browser(),
        { appearance: null, width: phone ? 390 : 1280, height: 860, phone },
      );
      await behindIngress(visitor.context(), `203.0.113.${60 + index}`);
      await visitor.goto(`${APP}/b/${slug}`);
      await visitor.locator(`[data-world="${id}"]`).waitFor();
      expect(
        await visitor
          .locator(`[data-world="${id}"]`)
          .getAttribute(`data-option-${key}`),
      ).toBe(choice);
      expect(await noSideScroll(visitor)).toBe(true);
      await visitor.waitForTimeout(1500);
      await capture(visitor, `living ${id} public`);

      await visitor
        .getByRole("button", { name: /réserver/i })
        .first()
        .click();
      const sheet = visitor.getByRole("dialog");
      await sheet.getByRole("button", { name: /Rehaussement de cils/ }).click();
      const tomorrow = dayLabel(addDays(businessToday("Europe/Paris"), 1));
      await sheet
        .getByRole("button", { name: new RegExp(`, ${tomorrow}$`) })
        .click();
      await sheet
        .getByRole("list", { name: `Créneaux du ${tomorrow}` })
        .getByRole("button")
        .first()
        .click();
      await sheet.getByLabel(/^Prénom/).fill("Inès");
      await sheet.getByLabel(/^Email/).fill(`ines-${slug}@client.test.local`);
      await sheet.getByRole("button", { name: "Continuer" }).click();
      await sheet
        .getByRole("button", { name: /Confirmer la réservation/ })
        .click();
      await sheet
        .getByRole("heading", { name: "Rendez-vous confirmé" })
        .waitFor();
      await capture(visitor, `living ${id} booked`);
      expect(broken).toEqual([]);
      const { rows: booked } = await db.query<{ status: string }>(
        `select a.status from public.appointments a join public.clients c on c.id = a.client_id
          where a.business_id = $1 and c.email = $2`,
        [pro.businessId, `ines-${slug}@client.test.local`],
      );
      expect(booked).toEqual([{ status: "confirmed" }]);
      await visitor.close();
      // Horizon alone takes 43 s on a good CI run: no graphics card there.
    }, 120_000);
  },
);
