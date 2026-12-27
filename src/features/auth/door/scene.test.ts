import { expect, it, vi } from "vitest";

import { outAt } from "./passage";
import { BREAK, breakAt, nameOf, WHOLE } from "./scene";

vi.mock("./sky", () => ({ createNuee: () => null }));
vi.mock("./warp", () => ({ createWarp: () => null }));

it.each([
  ["lea@exemple.fr", "Lea"],
  ["  élodie.martin@exemple.fr", "Élodie"],
  ["STUDIO75@exemple.fr", "Studio"],
  ["l", ""],
  ["75010@exemple.fr", ""],
  ["", ""],
])("writes the first word of %s: %s", (email, name) => {
  expect(nameOf(email)).toBe(name);
});

it("holds its breath, breaks, and is whole again under the word", () => {
  expect(breakAt(BREAK / 2)).toMatchObject({ open: 0, spark: 0 });
  expect(breakAt(1.2).open).toBeGreaterThan(0.9);
  expect(breakAt(WHOLE).open).toBe(0);
  const after = breakAt(3);
  expect(Math.max(after.open, after.spark, after.gather)).toBeLessThan(0.001);
});

it("shows its light first, then opens on the page and leaves nothing over it", () => {
  expect(outAt(0)).toMatchObject({ lit: 0, open: 0, done: false });
  expect(outAt(0.16)).toMatchObject({ open: 0 });
  expect(outAt(1.2)).toEqual({ lit: 1, open: 1, spill: 0, done: true });
});
