import { describe, expect, it } from "vitest";

import { contrast } from "@/features/experience/engine/tokens";

import { QUIET, seasonOf, seasons, treeLook, treeScene } from "./qr-tree-model";

const address = "https://higani.com/Q/A8F4K2M9P3";

describe("her tree, seen from above, is her code", () => {
  const scene = treeScene(address)!;
  const n = scene.modules.length;
  const at = (x: number, z: number) => [
    Math.round(z + scene.size / 2 - 0.5) - QUIET,
    Math.round(x + scene.size / 2 - 0.5) - QUIET,
  ];

  it("one standing column per module, dark where the code is dark", () => {
    const standing = scene.cells.filter((cell) => cell.kind !== "fall");
    expect(standing).toHaveLength(scene.size ** 2);
    for (const cell of standing) {
      const [r, c] = at(cell.x, cell.z) as [number, number];
      const dark = r >= 0 && c >= 0 && r < n && c < n && scene.modules[r]![c]!;
      expect(cell.kind === "paving").toBe(!dark);
    }
  });

  it("as the code, every dark column stands on the ground, above the paving", () => {
    for (const cell of scene.cells.filter(
      (c) => c.kind !== "fall" && c.kind !== "paving",
    )) {
      expect(cell.bottom[1]).toBe(0);
      expect(cell.top[1]).toBeGreaterThan(0.16);
    }
  });

  it("leaves over light modules only fall, never stand over a dark one", () => {
    for (const cell of scene.cells.filter((c) => c.kind === "fall")) {
      const [r, c] = at(cell.x, cell.z) as [number, number];
      expect(scene.modules[r]![c]).toBe(false);
    }
  });

  it("the trunk and branches stand under dark leaves only", () => {
    expect(scene.wood.length).toBeGreaterThan(1);
    for (const piece of scene.wood) {
      const leaf = scene.cells.find(
        (cell) =>
          cell.kind === "leaf" && cell.x === piece.x && cell.z === piece.z,
      );
      expect(leaf).toBeDefined();
      expect(piece.w).toBeLessThan(1);
    }
  });

  it("the same address grows the same tree", () => {
    expect(treeScene(address)).toEqual(scene);
  });

  it("no tree for an address the code cannot hold", () => {
    expect(treeScene("x".repeat(120))).toBeNull();
  });
});

describe("its colours", () => {
  const universes = [
    { paper: "#F2F0EC", ink: "#0B0B0B", accent: "#FF3B1F" },
    { paper: "#DCE2D4", ink: "#1E2620", accent: "#D2795A" },
    { paper: "#F1F0EA", ink: "#0E0E10", accent: "#D4FF00" },
    // Worst cases: a pale ink, a dark paper.
    { paper: "#F5F5F5", ink: "#BBBBBB", accent: "#FF2D55" },
    { paper: "#1A1A1A", ink: "#F2F2F2", accent: "#2B3BFF" },
  ];

  it("the code reads on its paving (7:1), whatever her universe and the season", () => {
    for (const colors of universes)
      for (const season of Object.keys(seasons) as (keyof typeof seasons)[]) {
        const look = treeLook(colors, season);
        expect(contrast(look.code, look.paving)).toBeGreaterThanOrEqual(7);
        // Her ink always tints it: never the season's tone as is.
        expect(look.code).not.toBe(seasons[season].code);
      }
  });

  it("dressed by the season of the day", () => {
    expect(seasonOf(new Date(2026, 3, 10))).toBe("printemps");
    expect(seasonOf(new Date(2026, 6, 1))).toBe("ete");
    expect(seasonOf(new Date(2026, 9, 1))).toBe("automne");
    expect(seasonOf(new Date(2026, 11, 4))).toBe("hiver");
    expect(seasonOf(new Date(2027, 1, 28))).toBe("hiver");
  });
});
