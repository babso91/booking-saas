import { describe, expect, it } from "vitest";

import type { GrowthRulesDto } from "../growth/data";
import { growthRulesSchema } from "../growth/schemas";
import {
  checkGrowth,
  firstTiers,
  growthDirty,
  growthDraft,
  windowChoices,
  type GrowthDraft,
} from "./growth-form";

const none: GrowthRulesDto = {
  tiers: [],
  windowDays: 365,
  referralPoints: null,
  version: 0,
};
const draft = (patch: Partial<GrowthDraft>): GrowthDraft => ({
  ...growthDraft(none),
  ...patch,
});

describe("the levels sent", () => {
  it("the first ladder is accepted as it is", () => {
    const checked = checkGrowth(draft({ tiers: firstTiers() }), 0);
    expect("command" in checked && checked.command).toEqual({
      tiers: [
        { name: "Fidèle", threshold: 3, perk: null },
        { name: "Complice", threshold: 8, perk: null },
        { name: "Privilège", threshold: 15, perk: null },
      ],
      windowDays: 365,
      referralPoints: null,
      expectedVersion: 0,
    });
    expect(
      growthRulesSchema.safeParse("command" in checked && checked.command)
        .success,
    ).toBe(true);
  });

  it("in the order of their visits, whatever the order they were typed in", () => {
    const tiers = [
      { key: "b", name: " Deux ", threshold: "10", perk: " Café " },
      { key: "a", name: "Un", threshold: "2", perk: "" },
    ];
    const checked = checkGrowth(draft({ tiers }), 4);
    expect("command" in checked && checked.command.tiers).toEqual([
      { name: "Un", threshold: 2, perk: null },
      { name: "Deux", threshold: 10, perk: "Café" },
    ]);
  });

  it("says which row is wrong: no name, no number, out of bounds, twice", () => {
    const row = (key: string, name: string, threshold: string) => ({
      key,
      name,
      threshold,
      perk: "",
    });
    const checked = checkGrowth(
      draft({
        tiers: [
          row("ok", "Un", "3"),
          row("double", "Deux", "3"),
          row("nom", " ", "4"),
          row("vide", "Quatre", ""),
          row("trop", "Cinq", "501"),
        ],
      }),
      0,
    );
    expect("errors" in checked && checked.errors.tiers).toEqual({
      double: { threshold: "Déjà pris." },
      nom: { name: "Donne-lui un nom." },
      vide: { threshold: "De 1 à 500." },
      trop: { threshold: "De 1 à 500." },
    });
  });

  it("points only while referral is offered, and never a wrong number", () => {
    const sent = (patch: Partial<GrowthDraft>) => checkGrowth(draft(patch), 0);
    const off = sent({ referral: false, points: "n’importe quoi" });
    expect("command" in off && off.command.referralPoints).toBeNull();
    const on = sent({ referral: true, points: "75" });
    expect("command" in on && on.command.referralPoints).toBe(75);
    for (const points of ["", "0", "10001", "1,5"])
      expect(sent({ referral: true, points })).toHaveProperty("errors.points");
  });
});

it("nothing to save until something really changed", () => {
  const rules = { ...none, version: 2, referralPoints: 50 };
  expect(growthDirty(growthDraft(rules), rules)).toBe(false);
  expect(growthDirty({ ...growthDraft(rules), referral: false }, rules)).toBe(
    true,
  );
  // The points of a referral that is off are not a change.
  expect(growthDirty({ ...growthDraft(none), points: "80" }, none)).toBe(false);
});

it("a period saved elsewhere stays among the choices", () => {
  expect(windowChoices(365)).toEqual([90, 180, 365, 730]);
  expect(windowChoices(100)).toEqual([90, 100, 180, 365, 730]);
});
