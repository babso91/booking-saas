import { describe, expect, it } from "vitest";

import { HIGANI_MODULES, selectModulesForCraft } from "./catalog";

describe("modules-hub catalog", () => {
  it("lists all 11 unique modules with valid /app routes", () => {
    expect(HIGANI_MODULES).toHaveLength(11);
    const ids = new Set(HIGANI_MODULES.map((m) => m.id));
    expect(ids.size).toBe(11);
    for (const mod of HIGANI_MODULES) {
      expect(mod.href.startsWith("/app/")).toBe(true);
    }
  });

  it("prioritizes recommended modules for field and creative presets", () => {
    const field = selectModulesForCraft("field");
    expect(field[0]?.recommended).toBe(true);
    expect(field.some((m) => m.id === "field-travel" && m.recommended)).toBe(
      true,
    );

    const creative = selectModulesForCraft("creative", "organization");
    expect(
      creative.some((m) => m.id === "manual-approval" && m.recommended),
    ).toBe(true);
  });
});
