import type { SiteConfig } from "@/features/sites/config";

import { contrast, luminance } from "./contrast";

// The living universes: an optional dress over her site, drawn in real time
// behind her real page (experience/living). As data only: what she may choose,
// and the colours it gives, the same for the server, her studio and her page.
//
// Her site keeps everything under it (its universe, colours, composition):
// taking the dress off gives her exact site back. Absent, nothing changes.

type Tones = {
  /** What is behind everything, and the text on it. */
  field: string;
  ink: string;
  /** Her booking button. */
  loud: string;
  /** The matter itself: her colour, and the one it turns to. */
  main: string;
  other: string;
};

type World = {
  label: string;
  /** One line, to her. */
  tag: string;
  options: Record<
    string,
    { label: string; choices: readonly (readonly [id: string, name: string])[] }
  >;
  tints: readonly (readonly [name: string, colour: string])[];
  tones: (tint: string, options: Record<string, string>) => Tones;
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
} as const;

const lettres = {
  label: "Les lettres",
  choices: Object.entries(letterings).map(
    ([id, { label }]) => [id, label] as const,
  ),
};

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
      lettres,
    },
    tints: [
      ["Grenadine", "#ff4d6d"],
      ["Mandarine", "#ff8a1f"],
      ["Pomme", "#5fcf4a"],
      ["Lagon", "#12b5c9"],
      ["Iris", "#6a5cff"],
      ["Perle", "#efe6da"],
    ],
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
      const [r, g, b] = rgb01(tint);
      const turned = hex([
        b * 0.55 + g * 0.45,
        r * 0.35 + b * 0.65,
        g * 0.5 + r * 0.5,
      ]);
      return {
        field,
        ink,
        main,
        loud: main,
        other: readable(turned, field, ratio),
      };
    },
  },
} as const satisfies Record<string, World>;

export type LivingWorldId = keyof typeof livingWorlds;
export const livingWorldIds = Object.keys(livingWorlds) as [
  LivingWorldId,
  ...LivingWorldId[],
];
export const livingWorld = (id: LivingWorldId): World => livingWorlds[id];

/** Her own sign: a word's initials, an emoji. Plain text, never markup. */
export const LIVING_SIGN_MAX = 12;

export type Living = {
  world: LivingWorldId;
  /** Her colour: everything else is computed from it, and reads. */
  tint: string;
  /** Her choices by option; the first one of each when absent. */
  options: Record<string, string>;
  /** Her own sign: a letter, a number, an emoji. Her logo when absent. */
  sign?: string;
  /** Her booking here (button's colour, page or sheet, bar or pill): her
   * site's own settings wait under it. */
  cta?: string;
  booking?: "page" | "sheet";
  quickBook?: "bar" | "pill";
};

/** Every option and choice it names exists in its world. */
export function isKnownLiving({ world, options }: Living) {
  const known = livingWorld(world).options;
  return Object.entries(options).every(([key, value]) =>
    known[key]?.choices.some(([id]) => id === value),
  );
}

/** Her choices, every option filled. */
export function livingOptions({
  world,
  options,
}: Pick<Living, "world" | "options">): Record<string, string> {
  return Object.fromEntries(
    Object.entries(livingWorld(world).options).map(([key, option]) => [
      key,
      options[key] ?? option.choices[0]![0],
    ]),
  );
}

export const livingTones = (living: Living) =>
  livingWorld(living.world).tones(living.tint, livingOptions(living));

export const livingLettering = (living: Living) =>
  letterings[livingOptions(living).lettres as keyof typeof letterings] ??
  letterings.franc;

type Dressed = Pick<SiteConfig, "tokens" | "booking" | "quickBook" | "living">;

/**
 * Her site in its living dress: the colours of her page, her booking, her
 * reviews and her infos all follow, because they read the same palette. Her
 * photos keep their own colours (the matter repaints them as they are).
 * Pure: what she saved underneath is never changed.
 */
export function livingLens<Config extends Dressed>(config: Config): Config {
  const { living } = config;
  if (!living) return config;
  const { field, ink, loud } = livingTones(living);
  return {
    ...config,
    booking: living.booking ?? "page",
    quickBook: living.quickBook ?? "pill",
    tokens: {
      type: "neutral",
      grade: "natural",
      motion: "settle",
      shape: "round",
      cta: living.cta,
      palette: {
        bg: field,
        ink,
        paper: field,
        inkOnPaper: ink,
        muted: readable(blend(ink, field, 0.3), field, 4.6, ink),
        line: blend(field, ink, 0.24),
        accent: loud,
        onAccent: textOn(loud),
      },
    },
  };
}

// Any colour stays readable. Shared with the matter (experience/living).

const clamp = (value: number) => Math.min(1, Math.max(0, value));

export const rgb01 = (colour: string) =>
  [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16) / 255) as [
    number,
    number,
    number,
  ];

export const hex = (channels: readonly number[]) =>
  `#${channels
    .map((value) =>
      Math.round(clamp(value) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

export function blend(from: string, to: string, amount: number) {
  const target = rgb01(to);
  return hex(
    rgb01(from).map((value, at) => value + (target[at]! - value) * amount),
  );
}

/** The same colour, pushed towards `to` until it reads on `ground`. */
export function readable(
  colour: string,
  ground: string,
  ratio = 4.5,
  to = luminance(ground) > 0.18 ? "#000000" : "#ffffff",
) {
  for (let step = 0; step <= 25; step += 1) {
    const tone = blend(colour, to, step / 25);
    if (contrast(tone, ground) >= ratio) return tone;
  }
  return to;
}

/** Black or white, with a breath of the ground when there is room for it. */
export function textOn(ground: string) {
  const pure =
    contrast("#ffffff", ground) > contrast("#000000", ground)
      ? "#ffffff"
      : "#000000";
  const soft = blend(pure, ground, 0.06);
  return contrast(soft, ground) >= 5.5 ? soft : pure;
}
