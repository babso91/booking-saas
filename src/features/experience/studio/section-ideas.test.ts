import { describe, expect, it } from "vitest";

import { siteLimits } from "@/features/sites/config";

import { sampleCatalog, sampleSite } from "../fixtures/sample-sites";
import { showcaseOf } from "../catalog/model";
import {
  COMMON_IDEAS,
  ideaHint,
  INFO_HINT,
  sectionIdeas,
} from "./section-ideas";

const site = (kind: string) => {
  const config = sampleSite("mila");
  return { ...config, brand: { ...config.brand, kind } };
};
const services = (...names: string[]) => {
  const [group] = showcaseOf(sampleCatalog);
  return [
    {
      category: null,
      services: names.map((name) => ({ ...group!.services[0]!, name })),
    },
  ];
};
const trade = (kind: string, ...names: string[]) =>
  sectionIdeas(site(kind), services(...names)).trade;

describe("section ideas by trade (Higani 12, 129)", () => {
  it.each([
    ["Cils & regard", "Entretien après la pose"],
    ["Prothésiste ONGULAIRE, manucure", "Entretien et remplissage"],
    ["Photographe de mariage", "Délais de livraison"],
    ["Coach sportif à domicile", "Tenue et équipement"],
    ["Cours de piano", "Niveaux et programme"],
    ["Toilettage canin", "Vaccins et santé"],
  ])("%s", (kind, idea) => expect(trade(kind)).toContain(idea));

  it("her services say it when her activity does not", () => {
    expect(trade("", "Rehaussement de cils", "Teinture sourcils")).toContain(
      "Entretien après la pose",
    );
    // Her own words first, whatever she also sells.
    expect(trade("Photographe", "Cils")).toContain("Formules et livrables");
  });

  it("nothing recognised, or a word that only looks like one: the common list", () => {
    for (const kind of ["", "Institut", "Photo-épilation", "Encadrement"])
      expect(trade(kind), kind).toEqual([]);
    expect(sectionIdeas(site(""), []).common).toEqual(
      Object.keys(COMMON_IDEAS),
    );
  });

  it("a title she already has is not offered again; its hint stays", () => {
    const config = {
      ...site("Cils & regard"),
      infoSections: [
        { id: "a", title: "Entretien après la pose", text: "" },
        { id: "b", title: "Mon parcours", text: "" },
      ],
    };
    const { trade, common } = sectionIdeas(config, []);
    expect(trade).toEqual(["Avant de poser des cils"]);
    expect(common).not.toContain("Mon parcours");
    expect(ideaHint("Entretien après la pose")).toMatch(/remplissage/);
    expect(ideaHint("Mon titre à moi")).toBe(INFO_HINT);
  });

  it("nobody is held to a trade: every other one's ideas stay within reach", () => {
    const { trade, others } = sectionIdeas(
      {
        ...site("Cils & regard"),
        infoSections: [{ id: "a", title: "Votre projet", text: "" }],
      },
      [],
    );
    const titles = others.flatMap((other) => other.titles);
    expect(titles).toContain("Délais de livraison");
    expect(titles).not.toContain("Votre projet");
    for (const title of trade) expect(titles).not.toContain(title);
    expect(sectionIdeas(site(""), []).others).toHaveLength(11);
  });

  it("every title fits her page", () => {
    for (const kind of [
      "cil",
      "ongle",
      "coiffeuse",
      "massage",
      "tatoueur",
      "photographe",
      "yoga",
      "cours",
      "plombier",
      "chien",
      "avocate",
    ]) {
      const ideas = trade(kind);
      expect(ideas.length, kind).toBeGreaterThan(0);
      for (const title of ideas)
        expect(title.length).toBeLessThanOrEqual(siteLimits.infoSectionTitle);
    }
  });
});
