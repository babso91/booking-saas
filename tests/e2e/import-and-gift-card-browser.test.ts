import { describe, expect, it } from "vitest";

import { signedInPage } from "./support/ecrin";
import { APP, db, professionalWithVisit } from "./support/studio";

describe("client import and gift cards, signed in", () => {
  it("a French Excel file keeps its accents", async () => {
    const pro = await professionalWithVisit("Nour", "Lou");
    const { page } = await signedInPage(pro.browser);
    await page.goto(`${APP}/app/clients`);
    await page.getByRole("link", { name: "Importer", exact: true }).click();
    await page.waitForURL("**/app/clients/import");
    await page.locator('input[type="file"]').setInputFiles({
      name: "clients.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "Prénom;Nom;E-mail\r\nZoé;Lefèvre;zoe@example.com\r\n",
        "latin1",
      ),
    });
    await page.getByRole("button", { name: "Vérifier 1 ligne" }).click();
    await page.getByRole("button", { name: "Importer 1 fiche" }).click();
    await page.getByText("Import terminé").first().waitFor();
    const { rows } = await db.query(
      "select first_name, last_name from public.clients where business_id = $1 and email = 'zoe@example.com'",
      [pro.businessId],
    );
    expect(rows).toEqual([{ first_name: "Zoé", last_name: "Lefèvre" }]);
  });

  it("a debit whose answer is lost, tried again, counts once", async () => {
    const pro = await professionalWithVisit("Nour", "Lou");
    const { page } = await signedInPage(pro.browser);
    await page.goto(`${APP}/app/growth`);
    await page.getByLabel(/^Montant/).fill("80");
    await page.getByLabel(/^Offert par/).fill("Claire");
    await page.getByLabel(/^Pour/).fill("Julie");
    await page.getByRole("button", { name: "Créer la carte cadeau" }).click();
    const debit = async () => {
      await page.getByRole("button", { name: "Encaisser / débiter" }).click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Débiter", exact: true })
        .click();
    };
    await page.getByLabel(/^Débiter/).fill("30");
    // The server debits, but its answer never comes back.
    let lost = 0;
    await page.route("**/app/growth", async (route) => {
      if (route.request().method() !== "POST" || lost) return route.fallback();
      lost++;
      await route.fetch();
      await route.abort();
    });
    await debit();
    await page.getByText("Action impossible").waitFor();
    await debit();
    await page.getByText(/Solde restant : 50/).waitFor();
    const { rows } = await db.query(
      `select c.remaining_amount_cents as left, count(r.id)::int as debits
         from public.gift_cards c
         join public.gift_card_redemptions r on r.gift_card_id = c.id
        where c.business_id = $1 group by c.id`,
      [pro.businessId],
    );
    expect(lost).toBe(1);
    expect(rows).toEqual([{ left: 5000, debits: 1 }]);
  });
});
