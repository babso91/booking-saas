// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { showcaseOf } from "../catalog/model";
import type { InfoSection as Info } from "../engine/config";
import { EngineProvider, type EngineEdit } from "../engine/engine";
import { renderConfigOf } from "../engine/from-site";
import { sampleCatalog, sampleSite } from "../fixtures/sample-sites";
import { InfoSection } from "./info-section";

// Higani point 16: one of her informative sections, in her page.

function renderInfo(
  info: Info,
  edit?: boolean,
  folds: { foldQuestions?: boolean; foldTexts?: boolean } = {},
) {
  const editing: EngineEdit | undefined = edit
    ? {
        photo: () => {},
        selected: null,
        service: () => {},
        selectedService: null,
      }
    : undefined;
  return render(
    <EngineProvider
      value={{
        config: { ...renderConfigOf(sampleSite("mila")), ...folds },
        photos: () => "",
        catalog: showcaseOf(sampleCatalog),
        book: () => {},
        ...(editing ? { edit: editing } : {}),
      }}
    >
      <InfoSection info={info} index={4} />
    </EngineProvider>,
  );
}

describe("InfoSection", () => {
  it("shows her title and her text, numbered", () => {
    const { container } = renderInfo({
      id: "avant",
      title: "Avant votre rendez-vous",
      text: "Venez les ongles nus.",
    });
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Avant votre rendez-vous",
      }),
    ).toBeTruthy();
    expect(screen.getByText("Venez les ongles nus.")).toBeTruthy();
    expect(container.textContent).toContain("(04)");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("keeps her line breaks", () => {
    const { container } = renderInfo({
      id: "a",
      title: "Déroulé",
      text: "Accueil.\nSoin.\nPaiement.",
    });
    const paragraph = container.querySelector("p.whitespace-pre-line")!;
    expect(paragraph.textContent).toBe("Accueil.\nSoin.\nPaiement.");
  });

  it("folds a long text behind « Lire la suite », whole in the page", () => {
    const text = "Une longue explication pleine de détails. ".repeat(20).trim();
    const { container } = renderInfo({ id: "a", title: "FAQ", text });
    const paragraph = container.querySelector("p.whitespace-pre-line")!;
    expect(paragraph.className).toContain("line-clamp-6");
    expect(paragraph.textContent).toBe(text);
    expect(
      screen
        .getByRole("button", { name: "Lire la suite" })
        .getAttribute("aria-expanded"),
    ).toBe("false");
  });

  it("her answered questions unfold one by one, the others stay hers (point 11)", () => {
    const { container } = renderInfo({
      id: "faq",
      title: "Questions fréquentes",
      text: "",
      questions: [
        { id: "a", question: "Puis-je venir accompagnée ?", answer: "Oui." },
        { id: "b", question: "Et les enfants ?", answer: " " },
      ],
    });
    const details = container.querySelectorAll("details");
    expect(details).toHaveLength(1);
    expect(details[0]!.open).toBe(false);
    expect(
      screen.getByRole("heading", {
        level: 3,
        name: "Puis-je venir accompagnée ?",
      }),
    ).toBeTruthy();
    expect(details[0]!.textContent).toContain("Oui.");
    expect(container.textContent).not.toContain("Et les enfants");
  });

  it("in her studio, an untitled, empty section says what it lacks", () => {
    renderInfo({ id: "a", title: " ", text: "" }, true);
    expect(
      screen.getByRole("heading", { level: 2, name: "Section sans titre" }),
    ).toBeTruthy();
    expect(
      screen.getByText(/Écris son texte ou ses questions dans Sections/),
    ).toBeTruthy();
  });

  it("on her public site, nothing is invented for an empty one", () => {
    const { container } = renderInfo({ id: "a", title: "", text: "" });
    expect(container.textContent).not.toContain("Section sans titre");
    expect(container.textContent).not.toContain("Écris son texte");
  });

  // Higani point 21: folded as she chose, « Replier » at hand once open.
  const questions = Array.from({ length: 7 }, (_, at) => ({
    id: `q${at}`,
    question: `Question ${at + 1} ?`,
    answer: `Réponse ${at + 1}.`,
  }));

  it("her questions folded: the first four, the others unfolded in place, folded back", () => {
    renderInfo({ id: "faq", title: "Questions", text: "", questions }, false, {
      foldQuestions: true,
    });
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(4);
    fireEvent.click(
      screen.getByRole("button", { name: "Voir les 7 questions" }),
    );
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(7);
    fireEvent.click(
      screen.getByRole("button", { name: /Replier les questions/ }),
    );
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(4);
  });

  it("not folded unless she chose it", () => {
    renderInfo({ id: "faq", title: "Questions", text: "", questions });
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(7);
    expect(screen.queryByRole("button", { name: /Voir les/ })).toBeNull();
  });

  it("her long text: whole when she chose it, else folded with « Replier » at hand", () => {
    const text = "Une phrase assez longue pour remplir une ligne. ".repeat(30);
    renderInfo({ id: "a", title: "Long", text }, false, { foldTexts: false });
    expect(screen.queryByRole("button", { name: "Lire la suite" })).toBeNull();
    cleanup();
    renderInfo({ id: "b", title: "Long", text });
    fireEvent.click(screen.getByRole("button", { name: "Lire la suite" }));
    // Several screens of it: « Replier » follows her down.
    expect(screen.getByRole("button", { name: /^Replier/ })).toBeTruthy();
  });
});
