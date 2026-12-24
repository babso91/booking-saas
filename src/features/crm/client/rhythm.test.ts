import { describe, expect, it } from "vitest";

import { at, profile } from "../../../../tests/support/crm-fixtures";
import { agoLabel, aheadLabel, everyLabel, rhythmOf } from "./rhythm";

const visits = (count: number, first: string, last: string) => ({
  completedCount: count,
  firstCompletedVisitAt: at(`${first}T10:00`),
  lastCompletedVisitAt: at(`${last}T23:30`),
});

describe("rhythmOf", () => {
  it("the average between her visits, and the day it leads to", () => {
    const rhythm = rhythmOf({
      ...profile({
        overview: visits(5, "2026-05-15", "2026-10-02"),
        upcoming: [],
      }),
      asOf: "2026-10-22T08:00:00.000Z",
    });
    expect(rhythm).toEqual({
      since: 20,
      every: 35,
      until: null,
      usual: "2026-11-06",
      late: false,
    });
  });

  it("counts calendar days of the business, not 24-hour spans", () => {
    const rhythm = rhythmOf({
      ...profile({ overview: visits(5, "2026-05-15", "2026-10-02") }),
      // Already the 3rd in Paris, still the 2nd in UTC.
      asOf: "2026-10-02T22:30:00.000Z",
    });
    expect(rhythm.since).toBe(1);
  });

  it("no average before three visits; longer than usual only with nothing planned", () => {
    const asOf = "2026-10-22T08:00:00.000Z";
    const two = profile({ overview: visits(2, "2026-05-15", "2026-10-02") });
    expect(rhythmOf({ ...two, asOf }).every).toBeNull();
    const often = { overview: visits(5, "2026-09-04", "2026-10-02") };
    expect(rhythmOf({ ...profile(often), asOf }).late).toBe(false);
    expect(
      rhythmOf({ ...profile({ ...often, upcoming: [] }), asOf }).late,
    ).toBe(true);
  });

  it("says it in plain words", () => {
    expect([2, 7, 35, 90, 365, 800].map(everyLabel)).toEqual([
      "Tous les 2 jours environ",
      "Toutes les semaines environ",
      "Toutes les 5 semaines environ",
      "Tous les 3 mois environ",
      "Tous les 12 mois environ",
      "Tous les 2 ans environ",
    ]);
    expect([0, 1, 4, 30].map(agoLabel)).toEqual([
      "aujourd’hui",
      "hier",
      "il y a 4 jours",
      "il y a 4 semaines",
    ]);
    expect([0, 1, 3].map(aheadLabel)).toEqual([
      "aujourd’hui",
      "demain",
      "dans 3 jours",
    ]);
  });
});
