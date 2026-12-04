import { describe, expect, it } from "vitest";

import { qrModules, qrSvg } from "./qr";

// Decoding needs a camera-grade reader: every version (1 to 10, ASCII and
// UTF-8) was checked once with the system's QR decoder (CoreImage), and
// this matrix, read back as "https://x.fr", is kept as the reference.
const reference = [
  "111111100100001111111",
  "100000100011101000001",
  "101110101100101011101",
  "101110101000101011101",
  "101110101101101011101",
  "100000101010101000001",
  "111111101010101111111",
  "000000001001100000000",
  "101111100100101111100",
  "101001010110111111111",
  "001000111101011100110",
  "111111001100010011100",
  "110011101101011011001",
  "000000001000101111101",
  "111111100100100100110",
  "100000101010000111100",
  "101110101000101111011",
  "101110101101011010100",
  "101110101111101100100",
  "100000100000010011100",
  "111111101001101101010",
];

const rows = (modules: boolean[][]) =>
  modules.map((row) => row.map((on) => (on ? "1" : "0")).join(""));

// Level H (a code drawn as an object, half its modules can be shaded): this
// matrix of her permanent address was read back by CoreImage, like every
// version 1 to 10 filled to its last byte.
const referenceH = [
  "111111101010000100101001101111111",
  "100000101111101001000010101000001",
  "101110101110010110000101101011101",
  "101110100000110011001011101011101",
  "101110100100000101100100001011101",
  "100000101100110101001011101000001",
  "111111101010101010101010101111111",
  "000000001111111000001101000000000",
  "001110101001011101110001111100111",
  "100001000000110010100110011001001",
  "001010100110000110101100100101110",
  "111000011100000011100110110000100",
  "100001100101011001110101110000001",
  "010000000100110010111011101000101",
  "111101100000011100101010011000010",
  "101100010110011001001110111111111",
  "110111101001100000000001010110111",
  "101001000100111011011101100100011",
  "110011111011101111101000000000100",
  "010010001101100100011111100101111",
  "010101100000110101011010100111001",
  "110001000101001001111100111000001",
  "100101111111111100111110000011110",
  "100111011010001010010101100001111",
  "100000110011011000101110111110011",
  "000000001101111100000001100011001",
  "111111100110100100111011101011010",
  "100000100100000110101000100011111",
  "101110101000110011000110111111111",
  "101110101010111100010001110011010",
  "101110101010101001111100111001100",
  "100000100100111011111010011100100",
  "111111100011101101011001101001010",
];

describe("QR encoder", () => {
  it("encodes a short link exactly as the decoded reference", () => {
    expect(rows(qrModules("https://x.fr")!)).toEqual(reference);
  });

  it.each([
    [1, 1],
    [20, 2],
    [35, 3],
    [61, 4],
    [104, 6],
    [200, 10],
  ])("%i bytes: the smallest version that fits (%i)", (length, version) => {
    expect(qrModules("a".repeat(length))!.length).toBe(version * 4 + 17);
  });

  it("holds a permanent public address in 29 modules, readable printed small", () => {
    expect(qrModules("https://higani.com/Q/A8F4K2M9P3")!.length).toBe(29);
  });

  it("draws the three finder patterns and the timing lines", () => {
    const modules = qrModules("https://exemple.fr/labo/mila")!;
    const size = modules.length;
    for (const [x, y] of [
      [0, 0],
      [size - 7, 0],
      [0, size - 7],
    ] as const) {
      expect(modules[y]!.slice(x, x + 7)).toEqual(new Array(7).fill(true));
      expect(modules[y + 2]![x + 2]).toBe(true);
      expect(modules[y + 1]![x + 1]).toBe(false);
    }
    for (let i = 8; i < size - 8; i += 1) {
      expect(modules[6]![i]).toBe(i % 2 === 0);
      expect(modules[i]![6]).toBe(i % 2 === 0);
    }
    expect(modules[size - 8]![8]).toBe(true); // the dark module
  });

  it("level H: her permanent address exactly as the decoded reference", () => {
    expect(rows(qrModules("https://higani.com/Q/A8F4K2M9P3", "H")!)).toEqual(
      referenceH,
    );
  });

  it("level H holds 119 bytes in version 10, no more", () => {
    expect(qrModules("x".repeat(119), "H")!.length).toBe(57);
    expect(qrModules("x".repeat(120), "H")).toBeNull();
  });

  it("says no rather than drawing a code that cannot hold the text", () => {
    expect(qrModules("x".repeat(214))).toBeNull();
    expect(qrSvg("x".repeat(214))).toBeNull();
  });

  it("an SVG with its quiet zone and her colours", () => {
    const svg = qrSvg("https://x.fr", { dark: "#123456", light: "#FAFAFA" })!;
    expect(svg).toContain('viewBox="0 0 29 29"');
    expect(svg).toContain('fill="#123456"');
    expect(svg).toContain('fill="#FAFAFA"');
  });
});
