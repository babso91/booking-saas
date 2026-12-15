// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CRAFT_FORM_PRESETS } from "../craft-presets";
import type { FormTemplateDto } from "../types";

const mockTemplate: FormTemplateDto = {
  templateId: "11111111-1111-4111-8111-111111111111",
  status: "draft",
  draftVersion: 1,
  draft: CRAFT_FORM_PRESETS[0]!.draft,
  published: [],
};

const createMock = vi.fn().mockResolvedValue({ ok: true, data: mockTemplate });
const listMock = vi.fn().mockResolvedValue({ ok: true, data: [mockTemplate] });
const saveMock = vi.fn().mockResolvedValue({
  ok: true,
  data: { ...mockTemplate, draftVersion: 2 },
});
const publishMock = vi.fn().mockResolvedValue({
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

vi.mock("../actions/forms", () => ({
  listFormTemplatesAction: () => listMock(),
  createFormTemplateAction: (input: unknown) => createMock(input),
  saveFormDraftAction: (input: unknown) => saveMock(input),
  publishFormTemplateAction: (input: unknown) => publishMock(input),
}));

import { FormsStudio } from "./forms-studio";
import { SignaturePad } from "./signature-pad";

describe("FormsStudio & SignaturePad", () => {
  it("provides 5 valid craft presets with attestation fields", () => {
    expect(CRAFT_FORM_PRESETS).toHaveLength(5);
    for (const preset of CRAFT_FORM_PRESETS) {
      expect(preset.draft.fields.length).toBeGreaterThanOrEqual(3);
      expect(preset.draft.fields.some((f) => f.type === "attestation")).toBe(
        true,
      );
    }
  });

  it("installs a craft preset and publishes via real client-forms actions", async () => {
    render(<FormsStudio businessName="Studio Lucas" />);

    expect(
      await screen.findByText(/Décharge & consentement pré-séance tatouage/),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: /Fiche animal avant toilettage/i }),
    );
    expect(
      await screen.findByText(
        /Modèle « Fiche animal avant toilettage » ajouté/,
      ),
    ).toBeTruthy();
    expect(createMock).toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole("button", { name: /Publier cette fiche/ }),
    );
    expect(await screen.findByText(/Version publiée/)).toBeTruthy();
    expect(publishMock).toHaveBeenCalled();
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
