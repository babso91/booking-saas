import { it, expect } from "vitest";
import { PDFDocument } from "pdf-lib";
import { describeDocument, type Snapshot } from "./document";
import { renderPdf } from "./pdf";

const s: Snapshot = {
  kind: "visit",
  number: 3,
  issued: "2027-01-02T03:04:05Z",
  timezone: "Europe/Paris",
  business: "Nuance",
  buyer: "Raphaël Noël",
  buyerAddress: "12 rue du Marché, Lyon",
  issuer: {
    legal_name: "Nuance EI",
    address: "15 rue de la République, 69002 Lyon",
    siren: "000000000",
    legal_details: "Entreprise individuelle",
    vat_rate: 2000,
    vat_number: "FR00000000000",
  },
  service: "Couleur & soin",
  startsAt: "2026-12-29T13:00:00Z",
  total: 6500,
  currency: "EUR",
  advance: 1625,
  paidAt: "2026-12-17T14:00:00Z",
  advanceLabel: "arrhes",
  live: true,
  package: false,
};
it("computes VAT on the total and deducts the deposit exactly once", () => {
  const doc = describeDocument(s);
  expect(doc.ref).toBe("F-000003");
  expect(doc.rows.map((row) => row[1])).toEqual([
    "54,17 €",
    "54,17 €",
    "10,83 €",
    "65,00 €",
    "− 16,25 €",
    "48,75 €",
  ]);
});
it("distinguishes a live receipt, a test and an unknown payment", () => {
  const deposit = { ...s, number: null, kind: "deposit" as const };
  expect(describeDocument(deposit).title).toBe("Reçu de versement");
  for (const live of [false, null]) {
    expect(describeDocument({ ...deposit, live }).title).toContain(
      "Simulation",
    );
    expect(() => describeDocument({ ...s, live })).toThrow();
  }
  expect(() => describeDocument({ ...s, buyer: null })).toThrow();
  expect(() => describeDocument({ ...s, advance: 6501 })).toThrow();
  expect(() => describeDocument({ ...s, package: true })).toThrow();
});
it("does not claim payment from a completed appointment", () => {
  const visit = { ...s, number: null, advance: 0, live: null };
  expect(describeDocument(visit).title).toContain("Attestation");
  expect(describeDocument({ ...visit, package: true }).rows).toEqual([
    ["Règlement par carnet", "1 séance"],
  ]);
});
it("produces a readable A4 PDF, including accented text and long fields", async () => {
  const pdf = await PDFDocument.load(await renderPdf("example", s));
  expect(pdf.getTitle()).toBe("Facture F-000003");
  expect(pdf.getPageCount()).toBe(1);
  expect(pdf.getPage(0).getWidth()).toBeCloseTo(595, 0);
  const long = await PDFDocument.load(
    await renderPdf("example", {
      ...s,
      buyerAddress: "A".repeat(240),
      service: "Ligne\n()*".repeat(150),
    }),
  );
  expect(long.getPageCount()).toBeGreaterThan(1);
});
