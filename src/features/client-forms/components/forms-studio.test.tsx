// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ClientTermProvider } from "@/features/experience/studio/wording";
import { CLIENTE } from "@/features/wording/model";

import { CRAFT_FORM_PRESETS } from "../craft-presets";
import type { FormTemplateDto } from "../types";

const mockTemplate: FormTemplateDto = {
  templateId: "11111111-1111-4111-8111-111111111111",
  status: "draft",
  draftVersion: 1,
  draft: CRAFT_FORM_PRESETS[0]!.draft,
  published: [],
};

const createMock = vi.fn();
const listMock = vi.fn();
const saveMock = vi.fn();
const publishMock = vi.fn();

vi.mock("../actions/forms", () => ({
  listFormTemplatesAction: () => listMock(),
  createFormTemplateAction: (input: unknown) => createMock(input),
  saveFormDraftAction: (input: unknown) => saveMock(input),
  publishFormTemplateAction: (input: unknown) => publishMock(input),
}));

import { FormsStudio } from "./forms-studio";
import { SignaturePad } from "./signature-pad";

describe("FormsStudio & SignaturePad", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listMock.mockResolvedValue({ ok: true, data: [mockTemplate] });
    createMock.mockResolvedValue({ ok: true, data: mockTemplate });
    saveMock.mockResolvedValue({
      ok: true,
      data: { ...mockTemplate, draftVersion: 2 },
    });
    publishMock.mockResolvedValue({
      ok: true,
      data: {
        ...mockTemplate,
        status: "active",
        draftVersion: 2,
        published: [
          {
            versionId: "22222222-2222-4222-8222-222222222222",
            number: 1,
            publishedAt: "2026-12-15T19:00:00Z",
          },
        ],
      },
    });
  });

  it("provides 5 valid craft presets with attestation fields", () => {
    expect(CRAFT_FORM_PRESETS).toHaveLength(5);
    for (const preset of CRAFT_FORM_PRESETS) {
      expect(preset.draft.fields.length).toBeGreaterThanOrEqual(3);
      expect(preset.draft.fields.some((f) => f.type === "attestation")).toBe(
        true,
      );
    }
  });

  it("uses client wording, tutoiement, and publishes via real actions", async () => {
    render(
      <ClientTermProvider term={CLIENTE}>
        <FormsStudio businessName="Studio Lucas" />
      </ClientTermProvider>,
    );

    expect(await screen.findByText(/Tes fiches \(1\)/)).toBeTruthy();
    expect(screen.getByText(/Titre visible par la cliente/)).toBeTruthy();
    expect(
      screen.getByText(/à tes clientes avant le rendez-vous/),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: /Fiche animal avant toilettage/i }),
    );
    expect(
      await screen.findByText(
        /Modèle « Fiche animal avant toilettage » ajouté\. Tu peux/,
      ),
    ).toBeTruthy();
    expect(createMock).toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole("button", { name: /Publier cette fiche/ }),
    );
    expect(await screen.findByText(/Version publiée/)).toBeTruthy();
    expect(publishMock).toHaveBeenCalled();
  });

  it("maps server errors without displaying raw server messages and reuses requestId on retry", async () => {
    saveMock.mockResolvedValueOnce({
      ok: false,
      error: {
        code: "version_conflict",
        message: "RAW_PG_DETAIL_DO_NOT_SHOW",
      },
    });

    render(<FormsStudio businessName="Studio Lucas" />);
    expect(await screen.findByText(/Tes fiches \(1\)/)).toBeTruthy();

    const saveBtn = screen.getByRole("button", {
      name: /Enregistrer le brouillon/,
    });
    fireEvent.click(saveBtn);

    expect(
      await screen.findByText(/Cette fiche a été modifiée entre-temps/),
    ).toBeTruthy();
    expect(screen.queryByText(/RAW_PG_DETAIL_DO_NOT_SHOW/)).toBeNull();

    // Retry without changing the draft: must reuse the exact same requestId.
    fireEvent.click(saveBtn);
    expect(await screen.findByText(/Brouillon enregistré\./)).toBeTruthy();
    expect(saveMock).toHaveBeenCalledTimes(2);
    const firstKey = (saveMock.mock.calls[0]![0] as { requestId: string })
      .requestId;
    const secondKey = (saveMock.mock.calls[1]![0] as { requestId: string })
      .requestId;
    expect(firstKey).toBe(secondKey);
    expect(firstKey).not.toBe("00000000-0000-4000-8000-000000000000");
  });

  it("validates signer name and stroke on SignaturePad", () => {
    render(<SignaturePad attestationText="Attestation test" />);

    fireEvent.click(
      screen.getByRole("button", { name: /Valider la signature horodatée/ }),
    );
    expect(
      screen.getByText(/Indiquez votre prénom et nom avant de valider/),
    ).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText(/Sarah Benali/), {
      target: { value: "Lucas Martin" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Valider la signature horodatée/ }),
    );
    expect(screen.getByText(/Tracez votre signature/)).toBeTruthy();
  });
});
