import { expect, it } from "vitest";

import { sampleSite } from "../fixtures/sample-sites";
import { renderConfigOf } from "./from-site";
import { ensureReadable, renderedTextPairs } from "./harmony";
import { blendsIn, contrast, ctaColors, towards, veilStrength } from "./tokens";

// Higani point 130: whatever colours she tries, what is published reads.
it("500 random themes: every text her clients read, and her booking button's, at 4.5:1 or more", () => {
  const base = renderConfigOf(sampleSite("mila"));
  // Fixed seed: the same themes at every run.
  let seed = 7;
  const color = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return `#${Math.floor((seed / 2147483648) * 0xffffff)
      .toString(16)
      .padStart(6, "0")}`;
  };
  const keys = Object.keys(base.tokens.palette);
  for (let theme = 0; theme < 500; theme += 1) {
    const palette = Object.fromEntries(keys.map((key) => [key, color()]));
    const { tokens } = ensureReadable({
      ...base,
      tokens: {
        ...base.tokens,
        palette: palette as typeof base.tokens.palette,
        cta: color(),
      },
    });
    for (const { where, text, on } of renderedTextPairs(tokens.palette))
      expect(contrast(text, on), where).toBeGreaterThanOrEqual(4.5);
    const button = ctaColors(tokens, tokens.palette.accent);
    expect(contrast(button.fill, button.text)).toBeGreaterThanOrEqual(4.5);
  }
});

it("a button the colour of what is behind it is outlined, a distinct one is not", () => {
  expect(blendsIn("#F4F0EA", "#F6F1EC")).toBe(true);
  expect(blendsIn("#111111", "#F6F1EC")).toBe(false);
});

it("a veil over a photo is enough for its text, and no more than needed", () => {
  for (const [ink, bg] of [
    ["#F2EFE8", "#1F2721"],
    ["#111111", "#E9E4DA"],
  ] as const) {
    const strength = veilStrength(ink, bg);
    const worst = (amount: number) =>
      Math.min(
        ...["#FFFFFF", "#000000"].map((photo) =>
          contrast(ink, towards(photo, bg, amount)),
        ),
      );
    expect(worst(strength)).toBeGreaterThanOrEqual(4.5);
    expect(worst(strength - 0.03)).toBeLessThan(4.5);
  }
});
