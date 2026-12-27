import { contrast, luminance } from "./contrast";
import { blend, hex, readable, rgb01, textOn, turned } from "./living-colour";
import { skyColours } from "./living-sky";

// The catalogue of the living universes (living.ts wears them): what she may
// choose in each, and every colour it gives, computed from hers so that it
// reads. Their matter is drawn by experience/living/worlds.

/** What a section stands on: the page, its paper, or where it gets deep. */
export type Ground = "field" | "paper" | "deep";

type Tones = {
  /** What is behind everything, and the text on it. */
  field: string;
  ink: string;
  /** Her booking button. */
  loud: string;
  /** The matter itself: her colour, and the one it turns to. */
  main: string;
  other: string;
  /** Her booking, and the sections that stand on it. */
  deep?: { field: string; ink: string };
  /** The ground of the sections to read, where it is not the page's. */
  paper?: { field: string; ink: string };
  /** The other colours of its matter (the world's own names). */
  matter?: Record<string, string>;
};

type Tint = readonly [name: string, colour: string];
type Choices = {
  label: string;
  choices: readonly (readonly [id: string, name: string])[];
};

export type World = {
  label: string;
  /** One line, to her. */
  tag: string;
  options: Record<string, Choices>;
  /** The colours to start from: some matters have their own. */
  tints: (options: Record<string, string>) => readonly Tint[];
  tones: (tint: string, options: Record<string, string>) => Tones;
  /** `past`: her services have begun. The page's own ground when absent. */
  ground?: (section: string, past: boolean) => Ground;
  /** Her booking leaves the matter some room under its steps. */
  room?: true;
};

/** The letterings of the living universes, in the app's own faces. */
export const letterings = {
  franc: {
    label: "Franc",
    font: "--font-mila-body",
    weight: 800,
    upper: false,
    track: -0.035,
    lead: 0.98,
    scale: 1,
  },
  haut: {
    label: "Haut",
    font: "--font-nail-display",
    weight: 900,
    upper: true,
    track: 0,
    lead: 0.86,
    scale: 1.24,
  },
  classique: {
    label: "Classique",
    font: "--font-mila-display",
    weight: 600,
    upper: false,
    track: -0.03,
    lead: 0.98,
    scale: 1.04,
  },
  doux: {
    label: "Doux",
    font: "--font-living-soft",
    weight: 500,
    upper: false,
    track: -0.02,
    lead: 0.98,
    scale: 1.04,
  },
  delicat: {
    label: "Délicat",
    font: "--font-alma-display",
    weight: 300,
    upper: false,
    track: -0.04,
    lead: 0.95,
    scale: 1.04,
  },
  couture: {
    label: "Couture",
    font: "--font-mila-display",
    weight: 400,
    upper: false,
    track: -0.05,
    lead: 0.92,
    scale: 1.12,
  },
  fleuri: {
    label: "Fleuri",
    font: "--font-living-bloom",
    weight: 400,
    upper: false,
    track: -0.035,
    lead: 0.88,
    scale: 1.3,
  },
} as const;

/** Every lettering, the world's own first. */
const lettersFrom = (own: keyof typeof letterings, label = "Les lettres") => ({
  label,
  choices: [own, ...Object.keys(letterings).filter((id) => id !== own)].map(
    (id) => [id, letterings[id as keyof typeof letterings].label] as const,
  ),
});

/** Basins designed one by one; any other colour of hers makes its own. */
const basins: Record<
  string,
  {
    field: string;
    deep: string;
    paper: string;
    ink: string;
    loud: string;
    sun: string;
    petal: string;
  }
> = {
  "#8cc0a6": {
    field: "#eaf3e0",
    deep: "#16302a",
    paper: "#eef1e8",
    ink: "#1b261f",
    loud: "#e08561",
    sun: "#fff6df",
    petal: "#f0a489",
  },
  "#d39f84": {
    field: "#f0dfd1",
    deep: "#30180f",
    paper: "#f8ece2",
    ink: "#38201a",
    loud: "#a9c08f",
    sun: "#fff0d8",
    petal: "#fff4ea",
  },
  "#9fb2c0": {
    field: "#dbe4ea",
    deep: "#112231",
    paper: "#edf2f5",
    ink: "#152634",
    loud: "#f0b48f",
    sun: "#ffffff",
    petal: "#f7c9c0",
  },
  "#6fc3c1": {
    field: "#c8efec",
    deep: "#033036",
    paper: "#e6f7f5",
    ink: "#04343a",
    loud: "#ff8a5c",
    sun: "#fffbe8",
    petal: "#ffffff",
  },
};

/** Expressif: one ground for each, and the gels its letters are blown in. */
const gels: Record<
  string,
  Record<
    "night" | "onNight" | "paper" | "ink" | "on" | "loud" | "a" | "b" | "c",
    string
  >
> = {
  "#2b3bff": {
    night: "#0e0e10",
    onNight: "#ffffff",
    paper: "#f4f1ea",
    ink: "#0e0e10",
    on: "#ffffff",
    loud: "#ff5a36",
    a: "#ffb8dc",
    b: "chrome",
    c: "#ff5a36",
  },
  "#07080c": {
    night: "#fc38be",
    onNight: "#07080c",
    paper: "#f3f5f6",
    ink: "#07080c",
    on: "#ffffff",
    loud: "#7ce6fc",
    a: "#7ce6fc",
    b: "#fc38be",
    c: "chrome",
  },
  "#dd1f58": {
    night: "#3d0618",
    onNight: "#ffffff",
    paper: "#fff3ee",
    ink: "#3d0618",
    on: "#ffffff",
    loud: "#ffd23f",
    a: "#ffe3ea",
    b: "#7a0b2e",
    c: "chrome",
  },
  "#d4ff00": {
    night: "#0e0e10",
    onNight: "#ffffff",
    paper: "#f3f4ec",
    ink: "#0e0e10",
    on: "#0e0e10",
    loud: "#ff6bd6",
    a: "#0e0e10",
    b: "#ff6bd6",
    c: "chrome",
  },
};

/** Éditorial: the satin over the cover, its lining, the thread of her name. */
const satins: Record<
  string,
  Record<"lining" | "thread" | "paper" | "ink" | "on" | "loud", string>
> = {
  "#0c0b0c": {
    lining: "#ff3b1f",
    thread: "#f4f0e8",
    paper: "#f1ede5",
    ink: "#0c0b0c",
    on: "#f4f0e8",
    loud: "#ff3b1f",
  },
  "#03203d": {
    lining: "#eb2f33",
    thread: "#cfe3f2",
    paper: "#dfeaf3",
    ink: "#03203d",
    on: "#e8f2f9",
    loud: "#dc252a",
  },
  "#e9e1d6": {
    lining: "#1a1512",
    thread: "#1a1512",
    paper: "#f7f3ec",
    ink: "#1a1512",
    on: "#1a1512",
    loud: "#c8102e",
  },
  "#2b1a12": {
    lining: "#1fc7c9",
    thread: "#f1ddc6",
    paper: "#f3e8db",
    ink: "#2b1a12",
    on: "#f6e9da",
    loud: "#1fc7c9",
  },
};

/** Floraison: a petal, its heart, its tip, what flies from it, its page. */
const blooms: Record<
  string,
  Record<
    "field" | "on" | "heart" | "tip" | "loud" | "dust" | "deep" | "ink",
    string
  >
> = {
  "#fc75b4": {
    field: "#f0e5db",
    on: "#474329",
    heart: "#c02a68",
    tip: "#ffd3e2",
    loud: "#474329",
    dust: "#ffb62e",
    deep: "#ffd9e6",
    ink: "#474329",
  },
  "#fac7e1": {
    field: "#a5467c",
    on: "#fff1f8",
    heart: "#e0559c",
    tip: "#fff1f8",
    loud: "#004afd",
    dust: "#004afd",
    deep: "#f9cfe4",
    ink: "#4c1636",
  },
  "#ff9e0d": {
    field: "#070c29",
    on: "#efe7da",
    heart: "#d23a0a",
    tip: "#ffe2a8",
    loud: "#ff9e0d",
    dust: "#efe7da",
    deep: "#ffd48a",
    ink: "#070c29",
  },
  "#f1e7d8": {
    field: "#1f4d3f",
    on: "#fdf6ec",
    heart: "#e9c46a",
    tip: "#fbf5ea",
    loud: "#e9c46a",
    dust: "#e76f51",
    deep: "#fdf6ec",
    ink: "#1f4d3f",
  },
};

/** Matière: the colours each matter is found in. */
const slabs: Record<string, readonly Tint[]> = {
  metal: [
    ["Cuivre", "#d9865a"],
    ["Acier", "#cfd6dc"],
    ["Laiton", "#e0b45c"],
    ["Bleui", "#5f86c4"],
  ],
  laque: [
    ["Rouge", "#a80f1c"],
    ["Nuit", "#0e2450"],
    ["Sapin", "#0c4434"],
    ["Ivoire", "#e3dccb"],
  ],
  sable: [
    ["Dune", "#dcc3a0"],
    ["Volcan", "#3a3836"],
    ["Craie", "#e9e4da"],
    ["Ocre", "#cb7f4c"],
  ],
  papier: [
    ["Corail", "#ef5b3c"],
    ["Nuit", "#26357e"],
    ["Forêt", "#1f6b52"],
    ["Soleil", "#f2b632"],
  ],
  encre: [
    ["Noire", "#121216"],
    ["Bleue", "#1a2ca6"],
    ["Rouille", "#a63a17"],
    ["Forêt", "#12503a"],
  ],
  pierre: [
    ["Béton", "#b9b7b1"],
    ["Grès", "#dab88f"],
    ["Ardoise", "#48525b"],
    ["Terre", "#c0694c"],
  ],
  bois: [
    ["Noyer", "#5e3a26"],
    ["Chêne", "#c4965d"],
    ["Fumé", "#2c2421"],
    ["Frêne", "#dcc59d"],
  ],
};

/** Tracé: the colours of each line. */
const lines: Record<string, readonly Tint[]> = {
  ruban: [
    ["Vermillon", "#f0452b"],
    ["Bleu roi", "#2447f0"],
    ["Mousse", "#5c8a3a"],
    ["Prune", "#7d2a63"],
  ],
  corde: [
    ["Marine", "#24407c"],
    ["Safran", "#e8a321"],
    ["Brique", "#c2452f"],
    ["Sauge", "#7d9c86"],
  ],
  lumiere: [
    ["Rose", "#ff3d7f"],
    ["Ambre", "#ffa52e"],
    ["Glace", "#5fd8ff"],
    ["Menthe", "#4dffb0"],
  ],
  tube: [
    ["Cuivre", "#d9865a"],
    ["Chrome", "#cfd6dc"],
    ["Laqué rouge", "#cf2121"],
    ["Laqué bleu", "#1f56c9"],
  ],
  pinceau: [
    ["Outremer", "#2336c4"],
    ["Encre", "#1a1a1f"],
    ["Terre", "#b14a24"],
    ["Vert", "#1c6b4b"],
  ],
};

/** The same colour further round the wheel, at the same light. */
function hueBy(colour: string, by: number) {
  const [r, g, b] = rgb01(colour);
  const angle = (by * Math.PI) / 180;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return hex([
    r * (0.213 + c * 0.787 - s * 0.213) +
      g * (0.715 - c * 0.715 - s * 0.715) +
      b * (0.072 - c * 0.072 + s * 0.928),
    r * (0.213 - c * 0.213 + s * 0.143) +
      g * (0.715 + c * 0.285 + s * 0.14) +
      b * (0.072 - c * 0.072 - s * 0.283),
    r * (0.213 - c * 0.213 - s * 0.787) +
      g * (0.715 - c * 0.715 + s * 0.715) +
      b * (0.072 + c * 0.928 + s * 0.072),
  ]);
}

export const livingWorlds = {
  nuee: {
    label: "Nuée",
    tag: "Ton nom et tes photos, écrits par des grains vivants",
    options: {
      fond: {
        label: "Le fond",
        choices: [
          ["nuit", "Nuit"],
          ["jour", "Jour"],
          ["couleur", "Ta couleur"],
        ],
      },
      teintes: {
        label: "La couleur des grains",
        choices: [
          ["deux", "La tienne et une autre"],
          ["une", "La tienne seule"],
          ["photos", "Celles de tes photos"],
        ],
      },
      forme: {
        label: "La forme qu’ils prennent",
        choices: [
          ["sphere", "Sphère"],
          ["galaxie", "Galaxie"],
          ["noeud", "Nœud"],
          ["vague", "Vague"],
          ["signe", "Ton signe ou ton logo"],
        ],
      },
      grain: {
        label: "Les grains",
        choices: [
          ["poussiere", "Poussière"],
          ["confettis", "Confettis"],
          ["etoiles", "Étoiles"],
          ["signe", "Ton signe"],
        ],
      },
      humeur: {
        label: "Leur caractère",
        choices: [
          ["souffle", "Souffle"],
          ["vif", "Vif"],
          ["tourbillon", "Tourbillon"],
          ["maree", "Marée"],
        ],
      },
      lettres: lettersFrom("franc"),
    },
    tints: () => [
      ["Grenadine", "#ff4d6d"],
      ["Mandarine", "#ff8a1f"],
      ["Pomme", "#5fcf4a"],
      ["Lagon", "#12b5c9"],
      ["Iris", "#6a5cff"],
      ["Perle", "#efe6da"],
    ],
    room: true,
    tones(tint, { fond }) {
      const night = fond === "nuit";
      const field = night
        ? blend("#07070c", tint, 0.06)
        : fond === "jour"
          ? blend("#fbf9f5", tint, 0.05)
          : tint;
      const ink = textOn(field);
      const ratio = night ? 4 : 5;
      const main =
        fond === "couleur"
          ? ink
          : readable(tint, field, ratio, night ? "#ffffff" : "#000000");
      return {
        field,
        ink,
        main,
        loud: main,
        other: readable(turned(tint), field, ratio),
      };
    },
  },
  horizon: {
    label: "Horizon",
    tag: "Ton nom debout dans un paysage, à la lumière de l’heure",
    options: {
      lieu: {
        label: "Le lieu",
        choices: [
          ["lac", "Lac"],
          ["prairie", "Prairie"],
          ["dunes", "Dunes"],
          ["nuages", "Au-dessus des nuages"],
          ["sommets", "Sommets"],
          ["ville", "Ville"],
        ],
      },
      heure: {
        label: "La lumière",
        choices: [
          ["maintenant", "L’heure qu’il est"],
          ["aube", "Aube"],
          ["jour", "Plein jour"],
          ["couchant", "Couchant"],
          ["nuit", "Nuit"],
        ],
      },
      ciel: {
        label: "Le ciel",
        choices: [
          ["naturel", "Naturel"],
          ["eclipse", "Éclipse"],
          ["planete", "Planète"],
          ["aurore", "Aurore"],
        ],
      },
      air: {
        label: "Dans l’air",
        choices: [
          ["rien", "Rien"],
          ["lucioles", "Lucioles"],
          ["petales", "Pétales"],
          ["neige", "Neige"],
          ["pluie", "Pluie"],
        ],
      },
      lettre: {
        label: "Tes lettres sont en",
        choices: [
          ["couleur", "Ta couleur"],
          ["pierre", "Pierre"],
          ["miroir", "Miroir"],
          ["lumiere", "Lumière"],
        ],
      },
      lettres: lettersFrom("franc", "Leur dessin"),
    },
    tints: () => [
      ["Corail", "#ff6b4a"],
      ["Or", "#f0b429"],
      ["Sarcelle", "#1fa598"],
      ["Outremer", "#3d5afe"],
      ["Fuchsia", "#e0338a"],
      ["Craie", "#e9e2d4"],
    ],
    room: true,
    tones(tint, { heure, ciel }) {
      const { field, ink } = skyColours(
        hourOf(heure),
        tint,
        ciel === "eclipse",
      );
      return {
        field,
        ink,
        loud: tint,
        main: tint,
        other: tint,
        deep: { field: "#0b1230", ink: "#ffffff" },
      };
    },
  },
  matiere: {
    label: "Matière",
    tag: "Ton nom taillé dans une vraie matière",
    options: {
      matiere: {
        label: "La matière",
        choices: [
          ["metal", "Métal"],
          ["laque", "Laque mouillée"],
          ["sable", "Sable"],
          ["papier", "Papier découpé"],
          ["encre", "Encre"],
          ["pierre", "Pierre"],
          ["bois", "Bois incrusté"],
        ],
      },
      lettres: lettersFrom("franc"),
    },
    tints: ({ matiere }) => slabs[matiere ?? "metal"]!,
    room: true,
    tones(tint, { matiere }) {
      const drawn = matiere === "encre" || matiere === "papier";
      const field =
        matiere === "metal"
          ? blend("#141416", tint, 0.09)
          : matiere === "encre"
            ? blend("#f7f4ed", tint, 0.02)
            : matiere === "papier"
              ? blend(luminance(tint) > 0.4 ? "#fff6e0" : "#fbf3e8", tint, 0.11)
              : tint;
      const ink = drawn ? readable(tint, field, 7) : textOn(field);
      const night =
        matiere === "metal"
          ? blend("#26262a", tint, 0.16)
          : readable(
              luminance(tint) < 0.03
                ? blend(tint, "#ffffff", 0.1)
                : blend(tint, "#000000", 0.35),
              "#ffffff",
              7,
            );
      return {
        field,
        ink,
        loud: matiere === "metal" ? tint : ink,
        main: tint,
        other: tint,
        deep: { field: night, ink: "#ffffff" },
        matter: {
          mid: blend(
            hueBy(tint, luminance(tint) > 0.4 ? -28 : 34),
            "#ffffff",
            0.1,
          ),
        },
      };
    },
  },
  trace: {
    label: "Tracé",
    tag: "Une seule ligne parcourt ta page et relie tout",
    options: {
      trait: {
        label: "La ligne",
        choices: [
          ["ruban", "Ruban"],
          ["corde", "Corde"],
          ["lumiere", "Lumière"],
          ["tube", "Tube"],
          ["pinceau", "Pinceau"],
        ],
      },
      lettres: lettersFrom("franc"),
    },
    tints: ({ trait }) => lines[trait ?? "ruban"]!,
    room: true,
    tones(tint, { trait }) {
      const dark = trait === "lumiere";
      return {
        field: dark
          ? blend("#0a0a0e", tint, 0.035)
          : blend("#f5f2ea", tint, 0.05),
        ink: dark ? "#ffffff" : blend("#141416", tint, 0.1),
        loud: tint,
        main: tint,
        other: tint,
        deep: {
          field: dark
            ? blend("#1b1b22", tint, 0.14)
            : readable(blend(tint, "#000000", 0.2), "#ffffff", 7),
          ink: "#ffffff",
        },
      };
    },
  },
  floraison: {
    label: "Floraison",
    tag: "Une fleur née de ton nom, qui s’ouvre avec la page",
    options: {
      fleur: {
        label: "La fleur",
        choices: [
          ["nom", "Celle de ton nom"],
          ["pivoine", "Pivoine"],
          ["dahlia", "Dahlia"],
          ["pavot", "Pavot"],
          ["camelia", "Camélia"],
        ],
      },
      fond: {
        label: "Le fond",
        choices: [
          ["accorde", "Accordé à la fleur"],
          ["clair", "Clair"],
          ["nuit", "Nuit"],
        ],
      },
      lettres: lettersFrom("fleuri"),
    },
    tints: () => [
      ["Sable", "#fc75b4"],
      ["Flamant", "#fac7e1"],
      ["Nuit d’été", "#ff9e0d"],
      ["Porcelaine", "#f1e7d8"],
    ],
    room: true,
    tones(tint, { fond }) {
      const own = blooms[tint];
      const heart = own?.heart ?? blend(hueBy(tint, -16), "#000000", 0.32);
      const field =
        fond === "nuit"
          ? blend("#080a14", tint, 0.07)
          : fond === "clair" || !own
            ? blend("#f5efe7", tint, 0.06)
            : own.field;
      const kept = own?.field === field;
      const ink = kept ? own.on : textOn(field);
      const deep = own?.deep ?? blend("#ffffff", tint, 0.26);
      return {
        field,
        ink,
        loud: kept ? own.loud : readable(tint, field, 3),
        main: tint,
        other: heart,
        deep: {
          field: deep,
          ink: own?.ink ?? readable(blend("#141414", tint, 0.2), deep, 9),
        },
        matter: {
          heart,
          tip: own?.tip ?? blend(tint, "#ffffff", 0.68),
          dust: own?.dust ?? readable(turned(tint), deep, 1.6),
        },
      };
    },
  },
  sensoriel: {
    label: "Sensoriel animé",
    tag: "De l’eau, de la lumière, du calme",
    options: { lettres: lettersFrom("delicat") },
    tints: () => [
      ["Olive", "#8cc0a6"],
      ["Argile", "#d39f84"],
      ["Brume", "#9fb2c0"],
      ["Lagon", "#6fc3c1"],
    ],
    tones(tint) {
      const ink = readable(blend("#141414", tint, 0.14), "#ffffff", 14);
      const loud = turned(tint);
      const basin = basins[tint] ?? {
        field: blend("#ffffff", tint, 0.2),
        deep: blend("#070d0e", tint, 0.16),
        paper: blend("#ffffff", tint, 0.08),
        ink,
        loud,
        sun: "#fffaf0",
        petal: blend(loud, "#ffffff", 0.45),
      };
      return {
        field: basin.field,
        ink: basin.ink,
        // Her prices are written with it, deep in the water.
        loud: readable(basin.loud, basin.deep),
        main: basin.ink,
        other: basin.loud,
        deep: { field: basin.deep, ink: basin.paper },
        matter: {
          // The stone stays light enough for her words.
          stone: readable(tint, basin.ink, 6, "#ffffff"),
          sun: basin.sun,
          petal: basin.petal,
        },
      };
    },
    ground: (_, past) => (past ? "deep" : "field"),
  },
  editorial: {
    label: "Éditorial animé",
    tag: "Ton nom tissé dans un satin, une couverture dessous",
    options: {
      photos: {
        label: "Tes photos",
        choices: [
          ["encre", "En noir et blanc"],
          ["couleur", "En couleur"],
        ],
      },
      lettres: lettersFrom("couture"),
    },
    tints: () => [
      ["Encre", "#0c0b0c"],
      ["Égyptien", "#03203d"],
      ["Perle", "#e9e1d6"],
      ["Dune", "#2b1a12"],
    ],
    ground: (section) => (section === "opening" ? "deep" : "field"),
    tones(tint) {
      const own = satins[tint];
      const paper = own?.paper ?? blend("#f6f2ea", tint, 0.05);
      const lining = own?.lining ?? readable(turned(tint), tint, 2);
      return {
        field: paper,
        ink: own?.ink ?? readable(blend("#121012", tint, 0.16), paper, 12),
        loud: own?.loud ?? lining,
        main: tint,
        other: lining,
        deep: { field: tint, ink: own?.on ?? textOn(tint) },
        matter: { lining, thread: own?.thread ?? textOn(tint) },
      };
    },
  },
  expressif: {
    label: "Expressif animé",
    tag: "Ton nom gonflé en gel, la couleur qui coule",
    options: { lettres: lettersFrom("haut") },
    tints: () => [
      ["Cobalt", "#2b3bff"],
      ["Néon", "#07080c"],
      ["Cerise", "#dd1f58"],
      ["Acide", "#d4ff00"],
    ],
    room: true,
    ground: (section) =>
      section === "work"
        ? "deep"
        : ["opening", "portrait", "end"].includes(section)
          ? "field"
          : "paper",
    tones(tint) {
      const own = gels[tint];
      const loud = own?.loud ?? readable(turned(tint), tint, 1.8);
      const paper = own?.paper ?? blend("#f6f3ec", tint, 0.03);
      const night =
        own?.night ??
        (contrast(tint, "#0e0e10") < 1.5 ? loud : blend("#0e0e10", tint, 0.05));
      return {
        field: tint,
        ink: own?.on ?? textOn(tint),
        loud,
        main: own?.a ?? blend(loud, "#ffffff", 0.45),
        other: loud,
        deep: { field: night, ink: own?.onNight ?? textOn(night) },
        paper: {
          field: paper,
          ink: own?.ink ?? readable(blend("#0e0e10", tint, 0.12), paper, 12),
        },
        matter: {
          a: own?.a ?? blend(loud, "#ffffff", 0.45),
          b: own?.b ?? "chrome",
          c: own?.c ?? loud,
        },
      };
    },
  },
} as const satisfies Record<string, World>;

/** The hours of the sky she may set; else the day's, until the page knows its own. */
function hourOf(heure = "maintenant") {
  return { aube: 6.7, couchant: 19.1, nuit: 22.6 }[heure] ?? 10.4;
}
