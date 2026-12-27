import { writeFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { generateDocuments } from "@/features/client-receipts/worker";
import { bookingClient } from "../integration/support/fixtures";
import { hydrated, noSideScroll, signedInPage } from "./support/ecrin";
import { APP, db, professionalWithVisit } from "./support/studio";

it("opts into invoicing, issues one PDF and keeps it accessible after disabling on a phone", async () => {
  const { browser, businessId, appointmentId } = await professionalWithVisit(
    "Nuance",
    "Lou",
  );
  const { rows } = await db.query<{ client_id: string }>(
    "select client_id from public.appointments where id=$1",
    [appointmentId],
  );
  const { page, errors } = await signedInPage(browser, {
    phone: true,
    width: 390,
    height: 844,
  });
  const proof = process.env.RECEIPTS_SCREENSHOT;
  try {
    await page.goto(APP + "/app/clients");
    await page
      .getByRole("link", { name: "Factures clients", exact: true })
      .click();
    const toggle = page.getByRole("switch", { name: "Factures automatiques" });
    await hydrated(toggle);
    expect(await toggle.isChecked()).toBe(false);
    const sampleLink = page.getByRole("link", {
      name: /Voir un exemple de facture/,
    });
    await sampleLink.waitFor();
    const response = await page.request.get(
      APP + (await sampleLink.getAttribute("href")),
    );
    expect(response.status()).toBe(200);
    expect(
      (await PDFDocument.load(await response.body())).getTitle(),
    ).toContain("Spécimen");
    expect(
      (
        await db.query(
          "select from private.receipt_counters where business_id=$1",
          [businessId],
        )
      ).rowCount,
    ).toBe(0);
    if (proof) {
      await writeFile(proof + "/specimen.pdf", await response.body());
      await page.screenshot({ path: proof + "/off.png" });
    }
    await toggle.click();
    await page.getByLabel("Nom légal").fill("Atelier Nuance EI");
    await page
      .getByLabel("Adresse complète")
      .fill("15 rue des Dahlias, 69002 Lyon");
    await page.getByLabel("SIREN", { exact: true }).fill("000000000");
    await page
      .getByLabel("Mentions de l’entreprise")
      .fill("Exemple fictif, sans valeur comptable.");
    await page.getByRole("combobox").selectOption("0");
    expect(await noSideScroll(page)).toBe(true);
    await page.getByRole("checkbox", { name: /J’ai vérifié/ }).check();
    await page.getByRole("button", { name: "Activer les factures" }).click();
    await page.getByText("Facturation automatique activée.").waitFor();
    await page.goto(APP + "/app/clients/" + rows[0]!.client_id);
    await (await hydrated(page.getByRole("tab", { name: "Dossier" }))).click();
    await page
      .getByRole("link", { name: "Coordonnées de facturation et PDF" })
      .click();
    await (
      await hydrated(page.getByLabel("Adresse de facturation"))
    ).fill("12 rue des Ormes, Lyon");
    await page.getByRole("checkbox", { name: /J’ai vérifié/ }).check();
    await page
      .getByRole("button", { name: "Enregistrer les coordonnées" })
      .click();
    await page
      .getByText("Coordonnées enregistrées pour les prochaines prestations.")
      .waitFor();
    await db.query(
      "update public.appointments set status='completed' where id=$1",
      [appointmentId],
    );
    await db.query(
      "update private.client_documents set retry_at='1999-01-01' where business_id=$1",
      [businessId],
    );
    expect((await generateDocuments(bookingClient(), 1)).stored).toBe(1);
    await page.getByRole("link", { name: "Gérer la facturation" }).click();
    await hydrated(toggle);
    expect(await toggle.isChecked()).toBe(true);
    await toggle.click();
    await page.getByRole("button", { name: "Désactiver les factures" }).click();
    await page.getByText(/Facturation désactivée/).waitFor();
    await page.reload();
    await hydrated(toggle);
    expect(await toggle.isChecked()).toBe(false);
    await page.goto(APP + "/app/clients/factures?client=" + rows[0]!.client_id);
    const link = page.getByRole("link", {
      name: /Télécharger le PDF.*F-000001/,
    });
    await link.waitFor();
    expect(await noSideScroll(page)).toBe(true);
    if (proof) await page.screenshot({ path: proof + "/history.png" });
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      link.click(),
    ]);
    const chunks: Buffer[] = [];
    for await (const chunk of await download.createReadStream())
      chunks.push(chunk);
    const pdf = await PDFDocument.load(Buffer.concat(chunks));
    expect(pdf.getTitle()).toBe("Facture F-000001");
    expect(errors).toEqual([]);
  } finally {
    await page.context().close();
  }
});
