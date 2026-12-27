import { describe, expect, it } from "vitest";

import {
  applyImportMapping,
  buildUnimportedReportCsv,
  decodeCsv,
  detectCsvDelimiter,
  guessImportMapping,
  neutralizeCsvFormulaCell,
  parseCsvContent,
} from "./csv-parser";

describe("parseCsvContent & detectCsvDelimiter", () => {
  it("parses French semicolon Planity/Excel CSV with UTF-8 BOM and quoted fields", () => {
    const csv =
      "\uFEFFPrénom;Nom;E-mail;Téléphone;Notes\r\n" +
      'Camille;"Dupont; Martin";camille@example.com;06 12 34 56 78;"Allergie ""latex"""\r\n' +
      "=FormulaName;Test;formula@example.com;;\r\n";

    expect(detectCsvDelimiter(csv)).toBe(";");
    const parsed = parseCsvContent(csv);

    expect(parsed.headers).toEqual([
      "Prénom",
      "Nom",
      "E-mail",
      "Téléphone",
      "Notes",
    ]);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toEqual({
      rowNumber: 2,
      cells: [
        "Camille",
        "Dupont; Martin",
        "camille@example.com",
        "06 12 34 56 78",
        'Allergie "latex"',
      ],
    });
    // Names starting with "=" stay plain text on import.
    expect(parsed.rows[1]?.cells[0]).toBe("=FormulaName");
  });

  it("auto-maps French and English headers from Planity/Fresha/Google exports", () => {
    expect(
      guessImportMapping([
        "Prénom",
        "Nom de famille",
        "Adresse E-mail",
        "Portable",
        "Commentaires",
        "Colonne inconnue",
      ]),
    ).toEqual({
      0: "firstName",
      1: "lastName",
      2: "email",
      3: "phone",
      4: "tags",
      5: null,
    });

    const parsed = parseCsvContent(
      "First Name,Last Name,Email,Phone\nNadia,Ben,nadia@example.com,+33611223344",
    );
    const mapped = applyImportMapping(
      parsed,
      guessImportMapping(parsed.headers),
    );
    expect(mapped).toEqual([
      {
        rowNumber: 2,
        firstName: "Nadia",
        lastName: "Ben",
        email: "nadia@example.com",
        phone: "+33611223344",
      },
    ]);
  });
});

describe("neutralizeCsvFormulaCell & buildUnimportedReportCsv", () => {
  it("neutralizes Excel formula prefixes (= + - @) in downloadable unimported reports", () => {
    expect(neutralizeCsvFormulaCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(neutralizeCsvFormulaCell("+cmd|' /C calc'!A0")).toBe(
      "'+cmd|' /C calc'!A0",
    );
    expect(neutralizeCsvFormulaCell("Camille")).toBe("Camille");

    const report = buildUnimportedReportCsv([
      { rowNumber: 2, state: "create", reason: null, displayName: "Camille" },
      {
        rowNumber: 3,
        state: "conflict",
        reason: "shared_phone",
        displayName: "=Evil",
      },
      {
        rowNumber: 4,
        state: "invalid",
        reason: "invalid_email",
        displayName: "Bad Mail",
      },
    ]);

    expect(report.startsWith("\uFEFF")).toBe(true);
    expect(report).not.toContain("Camille");
    expect(report).toContain("3;'=Evil;À examiner;");
    expect(report).toContain("4;Bad Mail;Ignorée;e-mail invalide");
  });
});

describe("decodeCsv", () => {
  it("keeps accents, from UTF-8 or from French Excel", () => {
    const excel = new Uint8Array([0x5a, 0x6f, 0xe9]); // « Zoé » in Windows-1252
    expect(decodeCsv(excel.buffer)).toBe("Zoé");
    expect(decodeCsv(new TextEncoder().encode("Zoé").buffer)).toBe("Zoé");
  });
});
