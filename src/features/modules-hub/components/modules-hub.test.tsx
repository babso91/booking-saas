// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ModulesHub } from "./modules-hub";

describe("ModulesHub", () => {
  it("highlights recommended modules when choosing a craft preset and filters by category", () => {
    render(<ModulesHub />);

    expect(screen.getByText("Mes modules par métier")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Domicile & Terrain" }));
    expect(screen.getAllByText("Recommandé").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("tab", { name: "Démarrage & Outils" }));
    expect(
      screen.getByText("Import fichier clients (Planity / Excel)"),
    ).toBeTruthy();
    expect(screen.getByText("Kit démarrage 10 min & messages")).toBeTruthy();
  });
});
