import { readFile } from "node:fs/promises";

import { expect, it } from "vitest";

import {
  expectAccessible,
  hydrated,
  noSideScroll,
  signedInPage,
} from "./support/ecrin";
import { APP, db, professionalWithVisit } from "./support/studio";

// Her client file, taken from the real server and the real PostgreSQL: the
// CSV that lands on her phone holds her own people and their visits.

it("downloads her clients, then every visit, as a file her spreadsheet opens", async () => {
  const { browser, businessId } = await professionalWithVisit("Noor", "Sacha");
  await professionalWithVisit("Alix", "Personne d’une autre");
  const { page, errors } = await signedInPage(browser, {
    phone: true,
    width: 390,
    height: 844,
  });
  await page.goto(`${APP}/app/clients`);
  await (
    await hydrated(page.getByRole("button", { name: "Récupérer mon fichier" }))
  ).click();
  const take = async () => {
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Télécharger" }).click(),
    ]);
    await page.getByText(/Fichier téléchargé : 1 ligne\./).waitFor();
    return {
      name: file.suggestedFilename(),
      text: await readFile(await file.path(), "utf8"),
    };
  };

  const contacts = await take();
  expect(contacts.name).toMatch(/^clients-.+-\d{4}-\d\d-\d\d\.csv$/);
  expect(contacts.text.startsWith("\uFEFFPrénom;Nom;E-mail;Téléphone")).toBe(
    true,
  );
  expect(contacts.text).toContain("Sacha");
  expect(contacts.text).not.toContain("Personne d’une autre");
  await expectAccessible(page, "son fichier clients");
  expect(await noSideScroll(page)).toBe(true);

  await page
    .getByRole("radio", { name: "Les contacts et tous leurs rendez-vous" })
    .check({ force: true });
  const visits = await take();
  expect(visits.name).toMatch(/^clients-et-visites-/);
  expect(visits.text).toContain("Durée (min);Prix (EUR);Statut");
  expect(visits.text).toContain("Sacha");

  const { rows } = await db.query<{ taken: number }>(
    "select sum(download_count)::int as taken from public.crm_export_jobs where business_id = $1",
    [businessId],
  );
  expect(rows[0]!.taken).toBe(2);
  expect(errors).toEqual([]);
});
