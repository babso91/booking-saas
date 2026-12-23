import {
  studioPalettes,
  STUDIO_SIGNATURE,
} from "@/features/appearance/palettes";
import { variablesOf } from "@/features/appearance/appearance";
import type { Finish } from "@/features/appearance/finish";
import { contrast, luminance } from "@/features/sites/contrast";
import type { VisitLookId } from "../agenda/visit-look";
import {
  blend,
  hex,
  livingTones,
  readable,
  rgb01,
  textOn,
} from "@/features/sites/living";

const chroma = (colour: string) => {
  const channels = rgb01(colour);
  return Math.max(...channels) - Math.min(...channels);
};
function hueOf(colour: string) {
  const [r, g, b] = rgb01(colour);
  return (Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b) * 180) / Math.PI;
}
const between = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
/** A full colour of that hue, made readable on her field. */
const swatch = (hue: number, field: string) =>
  readable(
    hex(
      [0, 240, 120].map(
        (shift) =>
          1 - 0.88 * Math.min(1, Math.max(0, between(hue + shift, 0) / 60 - 1)),
      ),
    ),
    field,
    4.5,
  );

/**
 * The colours of her living day, all drawn from her own; null when it opens
 * as a poster. Two that sit side by side, and one that speaks up, kept for
 * who is there now.
 */
export function dayTones(opening: Finish["opening"], accent: string | null) {
  if (opening === "affiche") return null;
  let tint = accent ?? STUDIO_SIGNATURE;
  // Black on a strong red weighs a ton: deepened a little, it carries white.
  if (opening === "couleur" && contrast(tint, "#ffffff") > 2.6)
    tint = readable(tint, "#ffffff", 5);
  const { field, ink, main, other } = livingTones({
    world: "nuee",
    tint,
    options: { fond: opening },
  });
  // By day, the colour that answers hers turns to mud once dark enough to read: its livelier neighbour then.
  const second =
    opening === "jour"
      ? [45, -45]
          .map((turn) => swatch(hueOf(tint) + turn, field))
          .reduce((a, b) => (chroma(b) > chroma(a) ? b : a))
      : other;
  const loud = Array.from({ length: 24 }, (_, at) => at * 15)
    .map((hue) => {
      const colour = swatch(hue, field);
      const away = Math.min(
        ...[tint, second]
          .filter((near) => chroma(near) > 0.12)
          .map((near) => between(hue, hueOf(near))),
        90,
      );
      return { colour, worth: chroma(colour) * away };
    })
    .reduce((best, one) => (one.worth > best.worth ? one : best)).colour;
  return {
    field,
    ink,
    main,
    other: second,
    loud,
    dark: luminance(field) < 0.18,
  };
}

/**
 * On Écrin's dial everything stays in her stone: her colour for who is there
 * now, and what comes next going from it to the ink of the engraving.
 */
export function dialTones(paper: string, ink: string, accent: string) {
  const dark = luminance(paper) < 0.18;
  return {
    field: paper,
    ink,
    main: blend(accent, ink, dark ? 0.3 : 0.1),
    other: blend(accent, ink, dark ? 0.85 : 0.6),
    loud: accent,
    dark,
  };
}

export type DayTones = NonNullable<ReturnType<typeof dayTones>>;

/**
 * The colour of that point of her day (0 to 1), as the grains show it. On a
 * dark field two colours mixed flat turn to khaki: they meet in light instead.
 */
export const toneAt = ({ main, other, ink, dark }: DayTones, along: number) =>
  dark
    ? blend(
        along < 0.5 ? main : other,
        ink,
        0.86 * (1 - Math.abs(2 * along - 1)),
      )
    : blend(blend(main, other, along), ink, 0.08 * Math.sin(Math.PI * along));

/** That colour at full light. */
function lit(colour: string) {
  const channels = rgb01(colour);
  const most = Math.max(...channels);
  return hex(channels.map((channel) => channel / most));
}

/**
 * A visit filled with the colour of its hour, `along` her day (0 to 1); what
 * is over fades. Now, absent and cancelled keep their own look.
 */
export function hourFill(tones: DayTones, look: VisitLookId, along: number) {
  const over = look === "completed" || look === "past";
  if (!over && look !== "ahead") return undefined;
  const hour = Math.min(1, Math.max(0, along));
  // At night grains add up to light: a flat takes the colour they reach, or it turns olive.
  // Softened, so that only who is there now speaks up.
  const tone = tones.dark
    ? blend(lit(hour < 0.5 ? tones.main : tones.other), tones.ink, 0.5)
    : toneAt(tones, hour);
  const backgroundColor = over
    ? blend(tones.field, tone, tones.dark ? 0.2 : 0.24)
    : tone;
  return { backgroundColor, color: textOn(backgroundColor) };
}

/** Everything around her day, on the same field: the room, its bell, its sheets. */
export function dayRoom({ field, ink, main, loud }: DayTones) {
  const over = (amount: number) => blend(field, ink, amount);
  const light = contrast(ink, "#000000") > contrast(ink, "#ffffff");
  const rail = light ? over(0.07) : ink;
  return {
    ...variablesOf({
      ...studioPalettes[light ? "dark" : "light"],
      paper: field,
      paperRaised: over(0.07),
      sand: over(0.1),
      sandDeep: over(0.16),
      line: over(0.18),
      lineStrong: over(0.38),
      ink,
      inkSoft: readable(over(0.76), field, 4.5, ink),
      inkMuted: readable(over(0.62), field, 4.5, ink),
      accent: loud,
      accentStrong: loud,
      accentSoft: over(0.12),
      signature: loud,
      onSignature: textOn(loud),
    }),
    "color-scheme": light ? "dark" : "light",
    "--background": field,
    "--foreground": ink,
    "--glass-rail-base": rail,
    "--glass-rail-ink": light ? ink : field,
    "--glass-tint": light ? main : textOn(ink) === "#ffffff" ? main : field,
    // The glass takes this room's colour, not the light of the others.
    ...(light ? { "--liquid-surface-scene": "none" } : null),
  } as Record<string, string>;
}
