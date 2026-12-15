import { describe, expect, it } from "vitest";

import { buildHiganiGlassPreset, GLASS_UNIVERSE_IDS } from "./presets";

describe("Higani Liquid Glass presets", () => {
  it("builds valid light and dark WebGL2 + Sweep presets for all 4 universes", () => {
    for (const style of GLASS_UNIVERSE_IDS) {
      for (const mode of ["light", "dark"] as const) {
        const preset = buildHiganiGlassPreset(style, mode);
        expect(preset.style).toBe(style);
        expect(preset.mode).toBe(mode);
        expect(preset.sweepColors).toHaveLength(4);
        expect(preset.accentHex).toMatch(/^#[0-9a-fA-F]{6}$/);
        expect(preset.cardTint).toBeGreaterThan(0);
        expect(preset.cardTint).toBeLessThan(1);
        expect(preset.sceneBackground).toContain("radial-gradient");
      }
    }
  });
});
