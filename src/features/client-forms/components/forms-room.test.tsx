// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { sampleForms } from "@/features/dashboard/fixtures/sample-forms";

import { FormsActionsContext, type FormsActions } from "../forms-actions";
import type { FormDraft } from "../types";
import { FormsRoom } from "./forms-room";

function open(some: boolean, change: Record<string, unknown> = {}) {
  const forms = sampleForms(some);
  const spied = Object.fromEntries(
    Object.entries({ ...forms.actions, ...change }).map(([key, call]) => [
      key,
      vi.fn(call as (input: unknown) => unknown),
    ]),
  ) as unknown as Record<keyof FormsActions, ReturnType<typeof vi.fn>>;
  render(
    <FormsActionsContext value={spied as unknown as FormsActions}>
      <FormsRoom initial={forms.list()} />
    </FormsActionsContext>,
  );
  return spied;
}
const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));
const title = () =>
  screen.getByRole<HTMLTextAreaElement>("textbox", {
    name: "Titre du questionnaire",
  });
const said = (text: string | RegExp) =>
  screen.findByText(text, undefined, { timeout: 3000 });

describe("writing a form", () => {
  it("from a model: one question added, refused while empty, then ready to send", async () => {
    const spied = open(false);
    click(/Avant l’intervention/);
    expect(screen.getByText("Brouillon : pas encore utilisable")).toBeTruthy();
    click("Ajouter une question");
    click("Utiliser ce questionnaire");
    expect(screen.getByText("Écris la question.")).toBeTruthy();
    expect(spied.createFormTemplateAction).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Ta question"), {
      target: { value: "Quel étage ?" },
    });
    click("Utiliser ce questionnaire");
    expect(await said(/Il est prêt/)).toBeTruthy();
    const { draft } = spied.createFormTemplateAction.mock.calls[0]![0] as {
      draft: FormDraft;
    };
    expect(draft.fields.at(-1)).toMatchObject({
      type: "short_text",
      label: "Quel étage ?",
      required: false,
    });
    expect(spied.publishFormTemplateAction).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Prêt à envoyer")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Utiliser ce questionnaire" }),
    ).toBeNull();
  });

  it("kept aside, it is saved but not usable", async () => {
    const spied = open(false);
    click(/Votre séance photo/);
    click("Garder en brouillon");
    expect(await said("Gardé de côté. Personne ne le voit.")).toBeTruthy();
    expect(spied.publishFormTemplateAction).not.toHaveBeenCalled();
    expect(screen.getByText("Brouillon : pas encore utilisable")).toBeTruthy();
  });

  it("changed elsewhere meanwhile: her words stay and go over the fresh version", async () => {
    let refused = false;
    const forms = sampleForms(true);
    const first = forms.list()[0]!;
    const spied = open(true, {
      readFormTemplateAction: async () => ({
        ok: true,
        data: { ...first, draftVersion: 9 },
      }),
      saveFormDraftAction: async (input: { draft: FormDraft }) => {
        if (!refused) {
          refused = true;
          return {
            ok: false,
            error: { code: "version_conflict", message: "" },
          };
        }
        return {
          ok: true,
          data: { ...first, draftVersion: 10, draft: input.draft },
        };
      },
    });
    fireEvent.change(title(), { target: { value: "Ma version" } });
    click("Enregistrer");
    expect(await said(/Tes mots sont toujours là/)).toBeTruthy();
    expect(title().value).toBe("Ma version");
    click("Enregistrer");
    await waitFor(() =>
      expect(spied.saveFormDraftAction).toHaveBeenCalledTimes(2),
    );
    expect(spied.saveFormDraftAction.mock.calls[1]![0]).toMatchObject({
      expectedDraftVersion: 9,
      draft: { title: "Ma version" },
    });
  });

  it("saved but not put to use: it stays to be done, and is not written twice", async () => {
    let calls = 0;
    const { publishFormTemplateAction } = sampleForms(true).actions;
    const spied = open(true, {
      publishFormTemplateAction: (input: unknown) => {
        if (++calls === 1) throw new TypeError("Failed to fetch");
        return publishFormTemplateAction(input);
      },
    });
    fireEvent.change(title(), { target: { value: "Vos cheveux d’abord" } });
    click("Enregistrer");
    await waitFor(() => expect(calls).toBe(1), { timeout: 3000 });
    expect(await said("Changements pas encore enregistrés")).toBeTruthy();
    click("Enregistrer");
    await waitFor(() => expect(calls).toBe(2), { timeout: 3000 });
    expect(spied.saveFormDraftAction).toHaveBeenCalledTimes(1);
    const ids = spied.publishFormTemplateAction.mock.calls.map(
      ([input]) => (input as { requestId: string }).requestId,
    );
    expect(ids[1]).toBe(ids[0]);
  });

  it("asks before letting unsaved words go", () => {
    open(true);
    fireEvent.change(title(), { target: { value: "Pas fini" } });
    click(/Votre massage/);
    expect(title().value).toBe("Pas fini");
    click("Laisser tomber");
    expect(title().value).toBe("Votre massage");
  });

  it("tried like the client: a question only appears after its answer", () => {
    open(true);
    click("L’essayer");
    const asked = "Qu’avez-vous fait, et quand ?";
    expect(screen.queryByLabelText(asked)).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Oui" }));
    expect(screen.getByLabelText(asked)).toBeTruthy();
    click("Essayer l’envoi");
    expect(screen.getByText("Merci de choisir une réponse.")).toBeTruthy();
    expect(
      screen.getByText("Merci de répondre à cette question."),
    ).toBeTruthy();
  });
});
