// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CrmImportClient } from "./crm-import-client";

const previewSpy = vi.fn().mockResolvedValue({
  ok: true,
  data: {
    jobId: "11111111-1111-4111-8111-111111111111",
    mappingVersion: "v1-digest-12345678",
    rows: [
      { rowNumber: 2, state: "create", reason: null, displayName: "Nadia Ben" },
      {
        rowNumber: 3,
        state: "conflict",
        reason: "shared_phone",
        displayName: "Léa",
      },
    ],
  },
});

const commitSpy = vi.fn().mockResolvedValue({
  ok: true,
  data: {
    status: "completed_with_errors",
    rows: [
      { rowNumber: 2, state: "create", reason: null, displayName: "Nadia Ben" },
      {
        rowNumber: 3,
        state: "conflict",
        reason: "shared_phone",
        displayName: "Léa",
      },
    ],
  },
});

vi.mock("../actions/import", () => ({
  previewCrmImportAction: (...args: unknown[]) => previewSpy(...args),
  commitCrmImportAction: (...args: unknown[]) => commitSpy(...args),
}));

afterEach(() => {
  cleanup();
  previewSpy.mockClear();
  commitSpy.mockClear();
});

describe("CrmImportClient", () => {
  it("walks through Planity CSV selection → auto-mapping → preview → commit → unimported report button", async () => {
    render(<CrmImportClient />);

    const input = screen.getByLabelText(/Sélectionner un fichier CSV/i);
    const csvText =
      "Prénom;Nom;E-mail;Téléphone\nNadia;Ben;nadia@example.com;0611223344\nLéa;;;0611223344";
    const file = new File([csvText], "export-planity.csv", {
      type: "text/csv",
    });
    // Polyfill file.arrayBuffer() in jsdom if absent.
    Object.defineProperty(file, "arrayBuffer", {
      value: async () => new TextEncoder().encode(csvText).buffer,
    });

    fireEvent.change(input, { target: { files: [file] } });

    expect(
      await screen.findByText(/Associer les colonnes \(export-planity\.csv\)/i),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: /Analyser sans importer/i }),
    );

    expect(await screen.findByText(/Aperçu avant import/i)).toBeTruthy();
    expect(screen.getByText(/Nadia Ben/)).toBeTruthy();
    expect(screen.getByText(/téléphone seul déjà utilisé/i)).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", {
        name: /Importer 1 nouveau\(x\) contact\(s\)/i,
      }),
    );

    expect(
      await screen.findByText(/Import terminé avec des lignes à examiner/i),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: /Télécharger les 1 ligne\(s\) non importée\(s\)/i,
      }),
    ).toBeTruthy();
  });
});
