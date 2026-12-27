import { describe, expect, it } from "vitest";

import {
  contrast,
  harmonies,
  models,
  patterns,
  printed,
  readable,
  standing,
} from "./print";
import { coloursOf } from "./logo";
import { loyaltyCardLookSchema } from "./schemas";

const own = { v: 1 as const, name: null, letter: null, logo: null };
const rewards = [
  { name: "Une boisson", cost: 50 },
  { name: "Une séance", cost: 1200 },
];
const at = (balance: number, more = {}) =>
  standing({ client: "Camille", balance, rewards, ...more });

describe("where the holder stands", () => {
  it("counts to the next reward, and says one that was just reached", () => {
    expect(at(1100).line).toBe("Encore 100 avant «\u00a0Une séance\u00a0»");
    expect(at(1200)).toMatchObject({
      share: 1,
      line: "«\u00a0Une séance\u00a0» est à vous",
      balance: "1 200",
    });
  });
  it("keeps to the truth at the edges: one point, a debt, no reward, a pause", () => {
    expect(at(1).unit).toBe("point");
    expect(at(-5)).toMatchObject({ share: 0, balance: "-5" });
    expect(at(10, { rewards: [] })).toMatchObject({ share: 0, line: "" });
    expect(at(60, { paused: true }).line).toBe("Programme en pause");
  });
});

describe("what she can choose", () => {
  it("every starting point is a look the server accepts", () => {
    for (const model of Object.values(models))
      expect(loyaltyCardLookSchema.safeParse({ ...own, ...model }).error).toBe(
        undefined,
      );
    expect(Object.keys(patterns)).toHaveLength(6);
  });
  it("prints her business's name and its first letter until she writes hers", () => {
    const look = { ...own, ...models.Flamant! };
    expect(printed(look, "élan Yoga")).toMatchObject({
      salon: "élan Yoga",
      letter: "É",
    });
    expect(
      printed(look, "Cabinet d’ostéopathie de la vallée").salon.length,
    ).toBe(28);
    expect(printed({ ...look, name: "  ", letter: " " }, "Zed")).toMatchObject({
      salon: "Zed",
      letter: "Z",
    });
  });
  it("moves a colour until it can be read, on any ground", () => {
    for (const [base, one] of Object.values(harmonies))
      expect(contrast(readable(one, base), base)).toBeGreaterThanOrEqual(4.5);
  });
  it("finds a logo's colours, and gives sets the server accepts", () => {
    const pixels = new Uint8ClampedArray(
      Array.from({ length: 1400 }, (_, i) =>
        i % 2 ? [15, 118, 110, 255] : [245, 158, 11, 255],
      ).flat(),
    );
    for (const [base, one, two] of coloursOf(pixels))
      expect(
        loyaltyCardLookSchema.safeParse({
          ...own,
          ...models.Encre!,
          base,
          one,
          two,
        }).success,
      ).toBe(true);
  });
});
