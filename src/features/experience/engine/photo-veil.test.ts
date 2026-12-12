import { describe, expect, it } from "vitest";

import { graded, leastVeil } from "./photo-veil";

type RGB = [number, number, number];
const flat = (value: number, count = 100) =>
  Array.from({ length: count }, (): RGB => [value, value, value]);
const white = (pixels: RGB[], need = 4.5) =>
  leastVeil([{ pixels, need }], "#FFFFFF", "#000000", 0.7);

describe("the least veil this photo needs (Higani 130)", () => {
  it("none on a dark place, some on a bright one, never past the full one", () => {
    expect(white(flat(20))).toBe(0);
    expect(white(flat(140))).toBeGreaterThan(0);
    expect(white(flat(140))).toBeLessThan(white(flat(255)));
    expect(white(flat(255))).toBeLessThanOrEqual(0.7);
  });

  it("what is behind the text, not the average; a stray pixel changes nothing", () => {
    expect(white([...flat(20, 70), ...flat(250, 30)])).toBe(white(flat(250)));
    expect(white([...flat(20, 99), ...flat(250, 1)])).toBe(0);
  });

  it("each text its need; the inverted name fails on mid tones only", () => {
    expect(white(flat(130), 3)).toBeLessThan(white(flat(130)));
    const name = (value: number) =>
      leastVeil(
        [{ pixels: flat(value), need: 3, invert: true }],
        "#FFFFFF",
        "#000000",
        0.7,
      );
    expect(name(20)).toBe(0);
    expect(name(250)).toBe(0);
    expect(name(128)).toBeGreaterThan(0);
  });

  it("no text on the photo (the name beside it): no veil", () => {
    expect(white([])).toBe(0);
  });

  it("the grade as it is painted", () => {
    expect(graded([200, 100, 50], "none")).toEqual([200, 100, 50]);
    expect(graded([100, 100, 100], "brightness(.9)")[0]).toBeCloseTo(90);
    const [r, g, b] = graded([200, 100, 50], "grayscale(1)");
    expect(r).toBeCloseTo(g);
    expect(g).toBeCloseTo(b);
  });
});
