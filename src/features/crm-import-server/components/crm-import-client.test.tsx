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

    const input = screen.getByLabelText("Choisir mon fichier CSV");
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

    // The first record, as the guessed columns fill it.
    expect(await screen.findByText("Nadia Ben")).toBeTruthy();
    expect(screen.getByText("nadia@example.com")).toBeTruthy();
    // Changing a column rewrites it, and frees the one it took.
    fireEvent.change(screen.getByLabelText("Prénom"), {
      target: { value: "1" },
    });
    expect(screen.getByText("Ben")).toBeTruthy();
    expect(screen.getByLabelText<HTMLSelectElement>("Nom").value).toBe("");
    fireEvent.change(screen.getByLabelText("Prénom"), {
      target: { value: "0" },
    });
    fireEvent.change(screen.getByLabelText("Nom"), { target: { value: "1" } });

    fireEvent.click(screen.getByRole("button", { name: /Vérifier 2 lignes/ }));

    expect(await screen.findByText("1 nouvelle fiche")).toBeTruthy();
    expect(previewSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        mapping: {
          "0": "firstName",
          "1": "lastName",
          "2": "email",
          "3": "phone",
        },
      }),
    );
    expect(screen.getByText("Nadia Ben")).toBeTruthy();
    expect(screen.getByText(/téléphone seul déjà utilisé/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Importer 1 fiche/ }));

    expect(await screen.findByText("1 fiche ajoutée")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /Télécharger 1 ligne/ }),
    ).toBeTruthy();
  });

  it("says what to do with an Excel file instead of reading it as text", async () => {
    render(<CrmImportClient />);
    const file = new File(["PK"], "clients.xlsx");
    Object.defineProperty(file, "arrayBuffer", {
      value: async () => new Uint8Array([0x50, 0x4b, 3, 4]).buffer,
    });
    fireEvent.change(screen.getByLabelText("Choisir mon fichier CSV"), {
      target: { files: [file] },
    });
    expect(await screen.findByText(/enregistre-le au format CSV/)).toBeTruthy();
  });
});
