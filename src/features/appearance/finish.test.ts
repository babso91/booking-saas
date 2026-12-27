import { describe, expect, it } from "vitest";
import { readFinish, finishKey, defaultFinish } from "./finish";
import { appearanceCss, defaultAppearance, paletteFor } from "./appearance";
import { contrast } from "@/lib/color/contrast";

describe("dashboard material and navigation", () => {
  it("keeps an existing account's defaults and ignores invalid or other-membership choices", () => {
    const data = {
      [finishKey("first", "lighting")]: "dark",
      [finishKey("first", "tabs")]: "bad",
      [finishKey("first", "opening")]: "aube",
      [finishKey("second", "tabs")]: "rise",
    };
    expect(readFinish(undefined, "first")).toEqual(defaultFinish);
    expect(readFinish(data, "first")).toEqual({
      ...defaultFinish,
      lighting: "dark",
    });
    expect(readFinish(data, "second")).toEqual({
      ...defaultFinish,
      tabs: "rise",
    });
  });
  it.each(["classique", "studio", "carnet", "ecrin"] as const)(
    "keeps the %s palette and chosen tint in both light conditions",
    (style) => {
      const value = {
        ...defaultAppearance,
        style,
        mode: "glass" as const,
        accent: "#BB284C",
      };
      const system = appearanceCss(value, "system");
      for (const light of ["dark", "light"] as const) {
        const p = paletteFor(
          style,
          value.ambiance,
          "glass",
          value.accent,
          light,
        );
        expect(system).toContain("color-scheme:" + light + ";");
        expect(appearanceCss(value, light)).toContain(
          "--paper:" + p.paper + ";",
        );
        expect(system).toContain("--glass-tint:#BB284C;");
        expect(contrast(p.onSignature, p.signature)).toBeGreaterThanOrEqual(
          4.5,
        );
        expect(contrast(p.accent, p.paperRaised)).toBeGreaterThanOrEqual(4.5);
      }
    },
  );
});
