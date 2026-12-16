// Higani point 30: her QR code is a tree. A voxel tree on a paved square;
// seen from straight above, it is her code: paving = light modules, leaves
// and bushes = dark ones, the corner lawns = the three finder patterns. This
// file holds what is drawn, without drawing it (three.js only renders it).

import { contrast, towards } from "@/features/experience/engine/tokens";

import { qrModules } from "./qr";

/** Light border the standard asks for, in modules: paved too. */
export const QUIET = 4;

export type Season = "printemps" | "ete" | "automne" | "hiver";

// What the tree wears each season, and the dark tone its leaves take seen
// from above: that tone is what a phone reads.
export const seasons: Record<
  Season,
  { leaves: string[]; code: string; shrub: string; grass: string }
> = {
  printemps: {
    leaves: ["#5E9C47", "#4E8B3E", "#6FAA52"],
    code: "#22461E",
    shrub: "#467F39",
    grass: "#3B6D30",
  },
  ete: {
    leaves: ["#2F6E2E", "#3C7D37", "#28612A"],
    code: "#163D18",
    shrub: "#2F6A2C",
    grass: "#2B5E28",
  },
  automne: {
    leaves: ["#C8572A", "#D9742F", "#B2401F", "#E0A23A"],
    code: "#7A2810",
    shrub: "#9C4A22",
    grass: "#5E6B2B",
  },
  hiver: {
    leaves: ["#E9EEF2", "#D7E0E8", "#C5D2DD"],
    code: "#24364A",
    shrub: "#5D7385",
    grass: "#4A5F70",
  },
};

/** The season of `date` (northern hemisphere, by month). */
export function seasonOf(date: Date): Season {
  const month = date.getMonth();
  if (month >= 2 && month <= 4) return "printemps";
  if (month >= 5 && month <= 7) return "ete";
  if (month >= 8 && month <= 10) return "automne";
  return "hiver";
}

export type TreeLook = {
  /** The light modules, and their three tones while it is a tree. */
  paving: string;
  pavings: string[];
  /** The dark modules seen from above: 7:1 at least on the paving. */
  code: string;
  ground: string;
  accent: string;
  leaves: string[];
  shrub: string;
  grass: string;
};

/**
 * Her universe dresses the square and the blossoms (its accent, used
 * sparingly), the season dresses the leaves. The code tone is darkened
 * towards her ink until it reads, black on white as a last resort.
 */
export function treeLook(
  colors: { paper: string; ink: string; accent: string },
  season: Season,
): TreeLook {
  const wear = seasons[season];
  let paving = towards(colors.paper, "#FFFFFF", 0.45);
  let code = towards(wear.code, colors.ink, 0.3);
  for (let step = 0; step < 10 && contrast(code, paving) < 7; step += 1)
    code = towards(code, colors.ink, 0.35);
  if (contrast(code, paving) < 7) [code, paving] = ["#000000", "#FFFFFF"];
  return {
    ...wear,
    paving,
    pavings: [
      paving,
      towards(paving, colors.paper, 0.6),
      towards(paving, "#FFFFFF", 0.4),
    ],
    code,
    ground: towards(colors.paper, colors.ink, 0.12),
    accent: colors.accent,
  };
}

export type CellKind = "paving" | "fall" | "grass" | "leaf" | "shrub";

/** One voxel column: from [as a tree, as the code] for its bottom and top. */
export type Cell = {
  x: number;
  z: number;
  kind: CellKind;
  bottom: [number, number];
  top: [number, number];
  /** 0 to 1: which of its season's tones. */
  tone: number;
  bloom: boolean;
  /** When it moves in the tree ↔ code switch (0 to 0.35). */
  delay: number;
  /** When it appears as the tree is born (0 to 1). */
  birth: [number, number];
};

/** Trunk and branches: thinner than a cell, always under a dark leaf. */
export type Wood = {
  x: number;
  z: number;
  w: number;
  bottom: number;
  top: number;
};

export type TreeScene = {
  cells: Cell[];
  wood: Wood[];
  /** Side of the square, quiet border included, in modules. */
  size: number;
  /** Highest leaf. */
  height: number;
  modules: boolean[][];
};

const CANOPY_BASE = 8.5;
const DOME = 0.5;

/** The tree for `address` (QR level H), or null if it cannot hold it. */
export function treeScene(address: string): TreeScene | null {
  const modules = qrModules(address, "H");
  if (!modules) return null;
  const n = modules.length;
  const size = n + 2 * QUIET;
  const radius = n * 0.4;
  const dark = (r: number, c: number) =>
    r >= 0 && c >= 0 && r < n && c < n && modules[r]![c]!;
  const finder = (r: number, c: number) =>
    (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  // Seeded: the same tree every time for the same code.
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const cells: Cell[] = [];
  const leaves = new Map<string, Cell>();
  let height = 0;
  const crown = (d: number, spread: number) => ({
    top: CANOPY_BASE + Math.sqrt(radius ** 2 - d ** 2) * DOME + rand() * spread,
    under:
      CANOPY_BASE +
      (radius - Math.sqrt(radius ** 2 - d ** 2)) * 0.3 +
      rand() * 0.8,
  });

  for (let r = -QUIET; r < n + QUIET; r += 1)
    for (let c = -QUIET; c < n + QUIET; c += 1) {
      const x = c + QUIET - size / 2 + 0.5;
      const z = r + QUIET - size / 2 + 0.5;
      const d = Math.hypot(x, z);
      const base = {
        x,
        z,
        bloom: false,
        delay: Math.min(1, d / (size * 0.7)) * 0.35,
        birth: [0, 0] as [number, number],
      };
      if (!dark(r, c)) {
        cells.push({
          ...base,
          kind: "paving",
          bottom: [0, 0],
          top: [0.16, 0.16],
          tone: rand(),
        });
        // Under the crown a light cell carries leaves too: they fall as the
        // tree becomes the code, leaving only the dark columns.
        if (d <= radius && !finder(r, c)) {
          const { top, under } = crown(d, 0.6);
          cells.push({
            ...base,
            kind: "fall",
            bottom: [under, under - 3],
            top: [top, under - 3],
            tone: rand(),
            bloom: rand() < 0.12,
            delay: rand() * 0.3,
          });
          height = Math.max(height, top);
        }
      } else if (finder(r, c))
        cells.push({
          ...base,
          kind: "grass",
          bottom: [0, 0],
          top: [0.55 + rand() * 0.25, 0.8],
          tone: rand(),
        });
      else if (d <= radius) {
        const { top, under } = crown(d, 0.9);
        const leaf: Cell = {
          ...base,
          kind: "leaf",
          bottom: [Math.min(under, top - 1), 0],
          top: [top, top],
          tone: rand(),
          bloom: rand() < 0.12,
        };
        cells.push(leaf);
        leaves.set(`${r},${c}`, leaf);
        height = Math.max(height, top);
      } else
        cells.push({
          ...base,
          kind: "shrub",
          bottom: [0, 0],
          top: [0.45 + rand() * 0.9, 1.1],
          tone: rand(),
        });
    }

  // Trunk at the leaf nearest the middle, branches along dark leaves only.
  const wood: Wood[] = [];
  const mid = Math.floor(n / 2);
  let center: [number, number] | null = null;
  for (let s = 0; s < n && !center; s += 1)
    for (let dr = -s; dr <= s && !center; dr += 1)
      for (let dc = -s; dc <= s && !center; dc += 1)
        if (leaves.has(`${mid + dr},${mid + dc}`))
          center = [mid + dr, mid + dc];
  if (center) {
    const trunk = leaves.get(`${center[0]},${center[1]}`)!;
    wood.push({
      x: trunk.x,
      z: trunk.z,
      w: 0.72,
      bottom: 0,
      top: CANOPY_BASE + 1.2,
    });
    for (const [dr, dc] of [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
      [1, 1],
      [-1, -1],
      [1, -1],
      [-1, 1],
    ] as const) {
      let [r, c] = center;
      let y = CANOPY_BASE - 0.4;
      for (let step = 1; step <= 6; step += 1) {
        r += dr;
        c += dc;
        const leaf = leaves.get(`${r},${c}`);
        if (!leaf) break;
        y += 0.3;
        if (y + 0.5 > leaf.bottom[0] + 1.2) break;
        wood.push({ x: leaf.x, z: leaf.z, w: 0.5, bottom: y, top: y + 0.5 });
      }
    }
  }

  // Birth: the square, then bushes and lawns, then the crown from its heart.
  const crownY = CANOPY_BASE + radius * DOME * 0.6;
  for (const cell of cells) {
    if (cell.kind === "paving") cell.birth = [0, 0.18 + 0.12 * cell.delay];
    else if (cell.kind === "grass" || cell.kind === "shrub") {
      const start = 0.18 + rand() * 0.15;
      cell.birth = [start, start + 0.14];
    } else {
      const d =
        Math.hypot(cell.x, cell.z, (cell.top[0] - crownY) * 1.4) /
        (radius * 1.2);
      const start = 0.42 + Math.min(1, d) * 0.3 + rand() * 0.06;
      cell.birth = [start, start + 0.16];
    }
  }

  return { cells, wood, size, height, modules };
}
