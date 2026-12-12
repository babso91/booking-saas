import { describe, expect, it } from "vitest";

import { filterLabel, NO_FILTER, suits } from "./slot-filter";

describe("only the times that suit her (point 61)", () => {
  it("each time of day, its bounds in one part only", () => {
    const at = (time: string) =>
      (["morning", "afternoon", "evening"] as const).filter((part) =>
        suits({ part, days: null }, `2026-12-02T${time}`),
      );
    expect(at("00:00")).toEqual(["morning"]);
    expect(at("11:59")).toEqual(["morning"]);
    expect(at("12:00")).toEqual(["afternoon"]);
    expect(at("17:59")).toEqual(["afternoon"]);
    expect(at("18:00")).toEqual(["evening"]);
    expect(at("23:30")).toEqual(["evening"]);
  });

  it("week or weekend, with the time of day", () => {
    // 2026-12-04 is a Friday, 05 a Saturday, 06 a Sunday.
    const weekend = { part: null, days: "weekend" } as const;
    expect(suits(weekend, "2026-12-04T23:00")).toBe(false);
    expect(suits(weekend, "2026-12-05T00:00")).toBe(true);
    expect(suits(weekend, "2026-12-06T10:00")).toBe(true);
    expect(suits({ part: null, days: "week" }, "2026-12-04T10:00")).toBe(true);
    expect(
      suits({ part: "morning", days: "weekend" }, "2026-12-05T14:00"),
    ).toBe(false);
  });

  it("nothing asked, nothing hidden; what is asked is said", () => {
    expect(suits(NO_FILTER, "2026-12-05T14:00")).toBe(true);
    expect(filterLabel(NO_FILTER)).toBe("");
    expect(filterLabel({ part: "morning", days: "weekend" })).toBe(
      "Matin, week-end",
    );
  });
});
