import { describe, expect, it } from "vitest";

import { signaturePresets } from "@/features/appearance/palettes";
import { contrast } from "@/features/sites/contrast";

import { todayModel } from "../client/today-model";
import {
  sampleInstant,
  sampleWeek,
  SAMPLE_TODAY,
} from "../fixtures/sample-week";
import { gapBefore } from "./suite";
import { dayRoom, dayTones, hourFill } from "./tones";

const tints = [
  ...signaturePresets.map(({ color }) => color),
  "#000000",
  "#ffffff",
  "#808080",
  "#ffff00",
  "#00ff00",
  "#ff0000",
];

describe("her living day", () => {
  it("opens as a poster unless she chose otherwise", () =>
    expect(dayTones("affiche", "#2B3BE5")).toBeNull());

  it.each(["nuit", "jour", "couleur"] as const)(
    "reads in every colour she may pick (%s)",
    (opening) => {
      for (const tint of tints) {
        const tones = dayTones(opening, tint)!;
        for (const key of ["ink", "loud"] as const)
          expect(
            contrast(tones[key], tones.field),
            `${tint} ${key}`,
          ).toBeGreaterThanOrEqual(4.5);
        for (const key of ["main", "other"] as const)
          expect(
            contrast(tones[key], tones.field),
            `${tint} ${key}`,
          ).toBeGreaterThanOrEqual(3);
        for (const along of [0, 0.3, 0.5, 0.8, 1])
          for (const look of ["ahead", "past"] as const) {
            const { backgroundColor, color } = hourFill(tones, look, along)!;
            expect(
              contrast(color, backgroundColor),
              `${tint} ${look} ${along}`,
            ).toBeGreaterThanOrEqual(4.5);
          }
        const room = dayRoom(tones) as Record<string, string>;
        for (const key of ["--ink-soft", "--ink-muted", "--accent"])
          expect(
            contrast(room[key]!, tones.field),
            `${tint} ${key}`,
          ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrast(room["--on-signature"]!, room["--signature"]!),
          tint,
        ).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it("says what is free between two visits, or her pause", () => {
    const model = todayModel(
      sampleWeek,
      SAMPLE_TODAY,
      Date.parse(sampleInstant(SAMPLE_TODAY, "14:05")),
    );
    const said = model.visits.map((_, index) => gapBefore(model, index));
    expect(said[0]).toBeNull();
    expect(said).toContain(model.pauses[0]!.label);
    const [first, second] = model.visits;
    const later = { ...second!, start: first!.end + 90 * 60_000 };
    expect(
      gapBefore({ ...model, pauses: [], visits: [first!, later] }, 1),
    ).toBe("1 h 30 libre");
  });
});
