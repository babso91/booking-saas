import { expect, it } from "vitest";

import { loyaltyCardLookSchema } from "./schemas";

const look = {
  v: 1,
  name: null,
  letter: null,
  matter: "nacre",
  layout: "titre",
  font: "bodoni",
  base: "#102030",
  one: "#aabbcc",
  two: "#ddeeff",
  edge: "#000000",
  metal: "or",
  gild: true,
  motif: "lune",
  pattern: "seme",
  size: 1,
  logo: null,
};
const accepts = (change: object) =>
  loyaltyCardLookSchema.safeParse({ ...look, ...change }).success;

it("accepts only the closed lists", () => {
  expect(accepts({})).toBe(true);
  expect(accepts({ letter: "👩‍🎨é&" })).toBe(true);
  expect(accepts({ letter: "ABCD" })).toBe(false);
  expect(accepts({ name: "x".repeat(29) })).toBe(false);
  expect(accepts({ base: "#ABCDEF" })).toBe(false);
  expect(accepts({ matter: "bois" })).toBe(false);
  expect(accepts({ metal: null })).toBe(false);
  expect(accepts({ metal: null, gild: false })).toBe(true);
  expect(accepts({ size: 3 })).toBe(false);
  expect(accepts({ url: "https://x.test" })).toBe(false);
});
