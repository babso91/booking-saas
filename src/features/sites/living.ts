import type { SiteConfig } from "@/features/sites/config";

import { blend, readable, textOn } from "./living-colour";
import { letterings, livingWorlds, type World } from "./living-worlds";

export * from "./living-colour";
export { letterings } from "./living-worlds";

// The living universes: an optional dress over her site, drawn in real time
// behind her real page (experience/living). As data only: what she may choose,
// and the colours it gives, the same for the server, her studio and her page.
//
// Her site keeps everything under it (its universe, colours, composition):
// taking the dress off gives her exact site back. Absent, nothing changes.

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
  const { field, ink, loud, deep } = livingTones(living);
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
        paper: deep?.field ?? field,
        inkOnPaper: deep?.ink ?? ink,
        muted: readable(blend(ink, field, 0.3), field, 4.6, ink),
        line: blend(field, ink, 0.24),
        accent: loud,
        onAccent: textOn(loud),
      },
    },
  };
}
