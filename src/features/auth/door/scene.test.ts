import { expect, it, vi } from "vitest";

import { nameOf } from "./scene";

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
