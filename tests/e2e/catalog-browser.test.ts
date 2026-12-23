import type { Page } from "playwright";
import { describe, expect, it } from "vitest";

import { capture } from "./support/capture";
import {
  expectAccessible,
  hydrated,
  look,
  noSideScroll,
  signedInPage,
} from "./support/ecrin";
import { APP, db, professionalWithVisit } from "./support/studio";

// Her catalogue in the real app, against PostgreSQL: a category of her own
// (no trade imposed), a service put in it, the category hidden online then
// deleted. Every write is applied at once and read back from the database
// and from the public API her mini-site reads. On a computer and on small
// phones, in several styles.

const VARIANTS = [
  {
    name: "computer, Classique",
    appearance: look("classique"),
    width: 1280,
    phone: false,
  },
  {
    name: "phone 390, Carnet",
    appearance: look("carnet"),
    width: 390,
    phone: true,
  },
  {
    name: "phone 320, Studio",
    appearance: look("studio", "dark"),
    width: 320,
    phone: true,
  },
  {
    name: "computer, Studio",
    appearance: look("studio"),
    width: 1280,
    phone: false,
  },
  {
    name: "computer, Carnet",
    appearance: look("carnet"),
    width: 1280,
    phone: false,
  },
  {
    name: "computer, Écrin",
    appearance: look("ecrin"),
    width: 1280,
    phone: false,
  },
];

async function publicCatalog(slug: string) {
  const response = await fetch(`${APP}/api/public/businesses/${slug}`);
  expect(response.ok).toBe(true);
  // The route answers { data: { business, services, catalog } }.
  const { data } = (await response.json()) as {
    data: {
      services: { name: string }[];
      catalog: {
        groups: {
          category: { name: string } | null;
          services: { name: string }[];
        }[];
      };
    };
  };
  return data;
}

const saveDialog = async (page: Page) => {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /^Enregistrer/ }).click();
  await dialog.waitFor({ state: "detached" });
};

describe.each(VARIANTS)(
  "her catalogue — $name",
  ({ name, appearance, width, phone }) => {
    it("a category of her own, a service in it, hidden online, then deleted", async () => {
      const { browser, businessId } = await professionalWithVisit(
        "Inès",
        "Lou",
      );
      const { rows } = await db.query<{ slug: string }>(
        "select slug from public.businesses where id = $1",
        [businessId],
      );
      const slug = rows[0]!.slug;
      const { page, errors } = await signedInPage(browser, {
        appearance,
        width,
        height: 800,
        phone,
      });
      const check = async (what: string) => {
        expect(await noSideScroll(page), what).toBe(true);
        await expectAccessible(page, what);
        await capture(page, `catalog ${name} ${what}`);
      };

      await page.goto(`${APP}/app/services`);
      await page
        .getByRole("heading", { name: "Prestations", level: 1 })
        .waitFor();
      const add = await hydrated(
        page.getByRole("button", { name: "Ajouter une catégorie" }),
      );
      await check("services");

      // A category she names herself.
      await add.click();
      await page.getByRole("dialog").waitFor();
      await page.getByRole("dialog").getByLabel("Nom").fill("Mains & henné");
      await check("new category");
      await saveDialog(page);
      await page
        .getByRole("heading", { name: "Mains & henné", level: 2 })
        .waitFor();
      const created = await db.query<{ id: string; visible: boolean }>(
        "select id, visible from public.service_categories where business_id = $1",
        [businessId],
      );
      expect(created.rows).toEqual([{ id: expect.any(String), visible: true }]);
      const categoryId = created.rows[0]!.id;

      // Her service, put in it: its tools open under its name.
      await page
        .getByRole("button", { name: "Rehaussement de cils", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Modifier Rehaussement de cils" })
        .click();
      await page.getByRole("dialog").getByLabel("Catégorie").selectOption({
        label: "Mains & henné",
      });
      await check("edit service with category");
      await saveDialog(page);
      await page
        .getByRole("region", { name: "Mains & henné" })
        .getByRole("heading", { name: "Rehaussement de cils" })
        .waitFor();
      expect(
        (
          await db.query(
            "select category_id from public.services where business_id = $1",
            [businessId],
          )
        ).rows,
      ).toEqual([{ category_id: categoryId }]);
      expect(
        (await publicCatalog(slug)).catalog.groups.map((group) => [
          group.category?.name ?? null,
          group.services.map((service) => service.name),
        ]),
      ).toEqual([["Mains & henné", ["Rehaussement de cils"]]]);
      await check("services in a category");

      // Its own link, to post or send (point 29): its booking, at once.
      await page
        .context()
        .grantPermissions(["clipboard-read", "clipboard-write"], {
          origin: APP,
        });
      await page
        .getByRole("button", { name: "Copier le lien de Rehaussement de cils" })
        .click();
      await page.getByText("Lien copié").waitFor();
      await check("service link copied");

      // Her booking simulated before any site of hers (point 43): an example,
      // said as such, on her real service and slots.
      await page
        .getByRole("button", {
          name: "Simuler la réservation de Rehaussement de cils",
        })
        .click();
      const simulation = page.getByRole("dialog", {
        name: "Simulation du parcours client",
      });
      await simulation.getByText(/Exemple de page/).waitFor();
      await page
        .frameLocator('iframe[title^="Ta page"]')
        .getByText("Simulation · Rien n’est réservé")
        .waitFor();
      await simulation
        .getByRole("button", { name: "Fermer", exact: true })
        .click();
      await simulation.waitFor({ state: "detached" });

      // Her price, changed on the row (point 42).
      const summary = page.getByRole("button", {
        name: /changer la durée et le prix de Rehaussement de cils/,
      });
      await summary.click();
      const quick = page.getByRole("form", {
        name: "Durée et prix de Rehaussement de cils",
      });
      await quick.getByLabel("Prix").fill("72,50");
      await check("quick edit");
      await quick.getByRole("button", { name: "Enregistrer" }).click();
      await quick.waitFor({ state: "detached" });
      expect(
        await summary.evaluate((node) => node === document.activeElement),
      ).toBe(true);
      expect(
        (
          await db.query(
            "select price_cents from public.services where business_id = $1",
            [businessId],
          )
        ).rows,
      ).toEqual([{ price_cents: 7250 }]);
      expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(
        new RegExp(
          `^${APP}/b/${slug}\\?prestation=rehaussement-de-cils-[0-9a-f]{8}$`,
        ),
      );

      // A second one, still empty: her list as it is organised.
      await page.getByRole("button", { name: "Ajouter une catégorie" }).click();
      await page.getByRole("dialog").getByLabel("Nom").fill("Regard");
      await saveDialog(page);
      await page.getByRole("heading", { name: "Regard", level: 2 }).waitFor();
      await check("two categories");

      // Hidden online: no longer offered on her page, still hers here.
      await page
        .getByRole("button", { name: "Modifier la catégorie Mains & henné" })
        .click();
      await page.getByRole("dialog").getByRole("switch").click();
      await saveDialog(page);
      await page.getByText(/masquée : pas réservable en ligne/).waitFor();
      // Not booked online any more: no link to hand out.
      expect(
        await page.getByRole("button", { name: /^Copier le lien de / }).count(),
      ).toBe(0);
      const hidden = await publicCatalog(slug);
      expect(hidden.catalog.groups).toEqual([]);
      expect(hidden.services).toEqual([]);

      // Deleted, after being said: the service stays, without a category.
      await page
        .getByRole("button", { name: "Modifier la catégorie Mains & henné" })
        .click();
      const dialog = page.getByRole("dialog");
      await dialog
        .getByRole("button", { name: "Supprimer cette catégorie" })
        .click();
      await dialog
        .getByText(/Sa prestation reste dans ta liste, sans catégorie/)
        .waitFor();
      await check("delete category");
      await dialog
        .getByRole("button", { name: "Supprimer la catégorie" })
        .click();
      await dialog.waitFor({ state: "detached" });
      await page
        .getByRole("region", { name: "Sans catégorie" })
        .getByRole("heading", { name: "Rehaussement de cils" })
        .waitFor();
      expect(
        (
          await db.query(
            "select category_id from public.services where business_id = $1",
            [businessId],
          )
        ).rows,
      ).toEqual([{ category_id: null }]);
      expect(
        (await publicCatalog(slug)).catalog.groups.map(
          (group) => group.category,
        ),
      ).toEqual([null]);

      expect(errors).toEqual([]);
    });
  },
);
