import { describe, expect, it } from "vitest";

import { agree, clientForm, clientWord } from "./model";

describe("formulations", () => {
  it("nomme ses clients selon son choix", () => {
    expect(clientWord("client")).toBe("client");
    expect(clientWord("cliente", { plural: true })).toBe("clientes");
    expect(clientWord("client", { plural: true, capital: true })).toBe(
      "Clients",
    );
    expect(clientForm("cliente")).toBe("feminine");
    expect(clientForm("client")).toBe("masculine");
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
});
