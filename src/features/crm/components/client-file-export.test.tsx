// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const request = vi.fn();
const link = vi.fn();
vi.mock("@/features/crm/export/actions", () => ({
  requestCrmExportAction: (input: unknown) => request(input),
  downloadCrmExportAction: (id: unknown) => link(id),
}));

import { ClientFileExport } from "./client-file-export";

const saved: string[] = [];
const fetched = vi.fn();

beforeEach(() => {
  saved.length = 0;
  request.mockReset().mockResolvedValue({
    ok: true,
    data: { jobId: "job-1", rowCount: 42 },
  });
  link
    .mockReset()
    .mockResolvedValue({ ok: true, data: { url: "/api/crm-export/job-1" } });
  fetched.mockReset().mockResolvedValue(
    new Response("a;b", {
      headers: {
        "content-disposition":
          'attachment; filename="clients-et-visites-atelier-2026-12-25.csv"',
      },
    }),
  );
  vi.stubGlobal("fetch", fetched);
  URL.createObjectURL = () => "blob:file";
  URL.revokeObjectURL = () => undefined;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push(this.download);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const download = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Télécharger" }));
  });
};
const open = (props = {}) => {
  render(<ClientFileExport {...props} />);
  fireEvent.click(
    screen.getByRole("button", { name: "Récupérer mon fichier" }),
  );
};

describe("her client file", () => {
  it("shows the columns of what she picks, then saves that file", async () => {
    open();
    expect(screen.getByText("Prochain rendez-vous")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("radio", {
        name: "Les contacts et tous leurs rendez-vous",
      }),
    );
    expect(screen.getByText("Durée (min)")).toBeTruthy();
    await download();
    expect(request).toHaveBeenCalledWith({
      scope: "contacts_and_visits",
      requestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    expect(link).toHaveBeenCalledWith("job-1");
    expect(saved).toEqual(["clients-et-visites-atelier-2026-12-25.csv"]);
    expect(screen.getByText("Fichier téléchargé : 42 lignes.")).toBeTruthy();
  });

  it("saves nothing when the server refuses, and says why", async () => {
    fetched.mockResolvedValue(
      Response.json({ error: { code: "export_expired" } }, { status: 410 }),
    );
    open();
    await download();
    expect(saved).toEqual([]);
    expect(screen.getByText(/Cet export a expiré/)).toBeTruthy();
    expect(screen.queryByText(/téléchargé/)).toBeNull();
  });

  it("asks the server for nothing in a preview", async () => {
    open({ sample: true });
    await download();
    expect(request).not.toHaveBeenCalled();
    expect(saved).toEqual([]);
  });
});
