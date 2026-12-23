import { describe, expect, it } from "vitest";

import { siteConfigSchema } from "./config";
import { contrast } from "./contrast";
import {
  livingLens,
  livingOptions,
  livingTones,
  livingWorld,
  livingWorldIds,
  type Living,
} from "./living";
import { sampleSiteConfig } from "./site-fixture";
import { coreLens, renderedFor } from "./universes";

const base = () => siteConfigSchema.parse(sampleSiteConfig());
const worn = (over: Partial<Living> = {}): Living => ({
  world: "nuee",
  tint: "#6a5cff",
  options: {},
  ...over,
});

// A pro may pick any colour: greys, neons, near black, near white.
const colours = ["00", "44", "88", "cc", "ff"].flatMap((r, _, steps) =>
  steps.flatMap((g) => steps.map((b) => `#${r}${g}${b}`)),
);

describe("a living universe over her site", () => {
  it("absent: her site is rendered exactly as before, on both plans", () => {
    const site = base();
    expect(renderedFor(site, "signature")).toBe(site);
    expect(renderedFor(site, "core")).toEqual(coreLens(site));
  });

  it("dresses both plans, and leaves what she saved untouched", () => {
    const site = { ...base(), living: worn() };
    const before = structuredClone(site);
    for (const plan of ["core", "signature"] as const) {
      const shown = renderedFor(site, plan);
      expect(shown.tokens.palette.bg).toBe(livingTones(site.living).field);
      expect(shown.content).toEqual(site.content);
      expect(shown.brand).toEqual(site.brand);
      expect(shown.booking).toBe("page");
      expect(shown.quickBook).toBe("pill");
    }
    expect(site).toEqual(before);
  });

  it("keeps her booking choices made for it", () => {
    const shown = livingLens({
      ...base(),
      living: worn({ cta: "#112233", booking: "sheet", quickBook: "bar" }),
    });
    expect(shown.tokens.cta).toBe("#112233");
    expect([shown.booking, shown.quickBook]).toEqual(["sheet", "bar"]);
  });

  it("reads, whatever her colour and her ground", () => {
    for (const world of livingWorldIds)
      for (const [fond] of livingWorld(world).options.fond?.choices ?? [
        ["", ""] as const,
      ])
        for (const tint of colours) {
          const { palette } = livingLens({
            ...base(),
            living: worn({ world, tint, options: fond ? { fond } : {} }),
          }).tokens;
          const said = `${world} ${fond} ${tint}`;
          for (const [text, ground] of [
            [palette.ink, palette.bg],
            [palette.inkOnPaper, palette.paper],
            [palette.muted, palette.bg],
            [palette.onAccent, palette.accent],
          ] as const)
            expect(contrast(text, ground), said).toBeGreaterThanOrEqual(4.5);
        }
  });

  it("fills every option, and refuses what it does not know", () => {
    expect(Object.keys(livingOptions(worn()))).toEqual(
      Object.keys(livingWorld("nuee").options),
    );
    const ok = (living: unknown) =>
      siteConfigSchema.safeParse({ ...base(), living }).success;
    expect(ok(worn({ options: { fond: "jour" }, sign: "é7" }))).toBe(true);
    expect(ok(worn({ options: { fond: "plage" } }))).toBe(false);
    expect(ok(worn({ options: { odeur: "nuit" } }))).toBe(false);
    expect(ok({ ...worn(), world: "autre" })).toBe(false);
    expect(ok(worn({ tint: "red" }))).toBe(false);
    expect(ok(worn({ sign: "un mot bien trop long" }))).toBe(false);
  });
});
