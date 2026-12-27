import { describe, expect, it } from "vitest";

import {
  agree,
  CLIENT,
  CLIENTE,
  clientTermSchema,
  clientWords,
  pluralOf,
} from "./model";

describe("le mot des personnes qui réservent", () => {
  it("s'accorde, au masculin comme au féminin", () => {
    expect(clientWords(CLIENT)).toMatchObject({
      Clients: "Clients",
      aClient: "un client",
      theClient: "le client",
      yourClient: "ton client",
      NoClient: "Aucun client",
    });
    expect(clientWords(CLIENTE)).toMatchObject({
      clients: "clientes",
      aClient: "une cliente",
      TheClient: "La cliente",
      yourClient: "ta cliente",
      NoClient: "Aucune cliente",
    });
  });

  it("s'élide devant une voyelle ou un h", () => {
    const eleve = { one: "élève", many: "élèves", feminine: true };
    expect(clientWords(eleve)).toMatchObject({
      Client: "Élève",
      aClient: "une élève",
      theClient: "l’élève",
      yourClient: "ton élève",
    });
    expect(
      clientWords({ one: "habitué", many: "habitués", feminine: false })
        .theClient,
    ).toBe("l’habitué");
  });

  it("propose le pluriel", () => {
    expect(
      ["élève", "habitué", "Français", "neveu", "animal", ""].map(pluralOf),
    ).toEqual(["élèves", "habitués", "Français", "neveux", "animaux", ""]);
  });

  it("garde un mot propre, et refuse ce qui n'en est pas un", () => {
    const term = (one: string) =>
      clientTermSchema.safeParse({ one, many: "membres", feminine: false });
    expect(term("  Élève ").data?.one).toBe("élève");
    expect(term("VIP").data?.one).toBe("VIP");
    expect(term("cavalier d’un jour").success).toBe(true);
    for (const refused of ["", "a", "<b>", "client 2", "a".repeat(21)])
      expect(term(refused).success).toBe(false);
  });
});

it("s'adresse à elle, à lui, ou sans accord", () => {
  const forms = {
    f: "Tu es connectée",
    m: "Tu es connecté",
    n: "Ta session est active",
  };
  expect(agree("feminine", forms)).toBe("Tu es connectée");
  expect(agree("masculine", forms)).toBe("Tu es connecté");
  expect(agree("neutral", forms)).toBe("Ta session est active");
  expect(agree(null, forms)).toBe("Ta session est active");
});
