import { describe, expect, it } from "vitest";

import { renderConfigOf } from "../engine/from-site";
import { siteConfigSchema } from "@/features/sites/config";
import { sampleSite } from "../fixtures/sample-sites";
import { emptyPractical } from "../practical";
import { savedConfigOf } from "./saved";
import { herKeys, inUniverse } from "./universe-switch";

// Higani point 121: another universe changes her look, never her content.

describe("inUniverse", () => {
  const mila = renderConfigOf(sampleSite("mila"));
  const alma = renderConfigOf(sampleSite("alma"));
  const hers = {
    ...mila,
    brand: { ...mila.brand, name: "Studio Inès", intro: "Mon approche." },
    bookingFormat: "calendar" as const,
    presentation: { labels: { intro: { title: "Mon histoire" } } },
    hidden: ["portrait" as const],
    practical: { ...emptyPractical, address: "12 rue Mercière, Lyon" },
    links: [{ network: "instagram" as const, url: "@studio.ines" }],
    infoSections: [
      { id: "avant", title: "Avant votre rendez-vous", text: "Venez à jeun." },
    ],
  };

  it("keeps all of her content: name, texts, photos, infos, links, labels, format", () => {
    const next = inUniverse(hers, alma, mila);
    for (const key of herKeys) expect(next[key]).toEqual(hers[key]);
    expect(next.links).toEqual([{ network: "instagram", url: "@studio.ines" }]);
  });

  it("keeps her informative sections (point 16) in another universe", () => {
    expect(herKeys).toContain("infoSections");
    expect(inUniverse(hers, alma, mila).infoSections).toEqual(
      hers.infoSections,
    );
  });

  it("takes the new universe's design", () => {
    const next = inUniverse(hers, alma, mila);
    expect(next.universe).toBe(alma.universe);
    expect(next.tokens).toEqual(alma.tokens);
    expect(next.sections).toEqual(alma.sections);
    expect(next.booking).toBe(alma.booking);
    expect(next.quickBook).toBe(alma.quickBook);
  });

  it("takes her living universe off: she chose another look", () => {
    const living = { world: "nuee" as const, tint: "#6a5cff", options: {} };
    expect(inUniverse({ ...hers, living }, alma, mila).living).toBeUndefined();
  });

  it("what she never filled stays the universe's (nothing invented)", () => {
    const { practical, links, presentation, ...bare } = hers;
    void practical;
    void links;
    void presentation;
    const next = inUniverse(bare, alma, mila);
    expect(next.practical).toEqual(alma.practical);
    expect(next.links).toEqual(alma.links);
  });

  it("gives back the look she had made, when she returns to a universe", () => {
    const mine = {
      ...hers,
      tokens: {
        ...mila.tokens,
        palette: { ...mila.tokens.palette, accent: "#8a2f5b" },
      },
      sections: [...mila.sections].reverse(),
    };
    const away = inUniverse(mine, alma, mila);
    expect(away.tokens).toEqual(alma.tokens);
    const written = { ...away, brand: { ...away.brand, intro: "Nouveau." } };
    // Exactly her site as it was, with what she wrote meanwhile.
    expect(inUniverse(written, mila, alma)).toEqual({
      ...mine,
      brand: written.brand,
    });
    expect(siteConfigSchema.safeParse(savedConfigOf(away)).success).toBe(true);
  });
});
