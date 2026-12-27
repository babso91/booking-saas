import { expect, it, vi } from "vitest";

import { BREAK, breakAt, nameOf, WHOLE } from "./scene";

vi.mock("./sky", () => ({ createNuee: () => null }));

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
