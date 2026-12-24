import type { CSSProperties } from "react";

import { livingLettering, livingTones } from "@/features/sites/living";

import type {
  GradeId,
  MotionId,
  Palette,
  ShapeId,
  SiteConfig,
  TypePairId,
} from "./config";

// The token library: each entry is designed, not a free value. A universe
// picks among them; Signature may mix them across universes.

export const typePairs: Record<
  TypePairId,
  {
    label: string;
    display: string;
    body: string;
    detail: string;
    displayWeight: number;
    displayCase: "none" | "uppercase";
    displayTracking: string;
    /** Small labels: monospace capitals, or quiet sentence case. */
    detailCaps: boolean;
  }
> = {
  didone: {
    label: "Didone éditoriale",
    display: "var(--font-mila-display)",
    body: "var(--font-mila-body)",
    detail: "var(--font-mila-mono)",
    displayWeight: 400,
    displayCase: "none",
    displayTracking: "-0.035em",
    detailCaps: true,
  },
  "soft-serif": {
    label: "Sérif douce",
    display: "var(--font-alma-display)",
    body: "var(--font-alma-body)",
    detail: "var(--font-alma-body)",
    displayWeight: 300,
    displayCase: "none",
    displayTracking: "-0.02em",
    detailCaps: false,
  },
  condensed: {
    label: "Grotesque condensée",
    display: "var(--font-nail-display)",
    body: "var(--font-nail-body)",
    detail: "var(--font-nail-mono)",
    displayWeight: 800,
    displayCase: "uppercase",
    displayTracking: "-0.01em",
    detailCaps: true,
  },
  neutral: {
    label: "Grotesque nette",
    display: "var(--font-site-sans)",
    body: "var(--font-site-sans)",
    detail: "var(--font-nail-mono)",
    displayWeight: 600,
    displayCase: "none",
    displayTracking: "-0.045em",
    detailCaps: false,
  },
};

/** Photo grades: one treatment for every photo, good or ordinary. */
export const grades: Record<
  GradeId,
  {
    label: string;
    filter: string;
    wash: { blend: CSSProperties["mixBlendMode"]; opacity: number } | null;
  }
> = {
  silver: {
    label: "Argentique N&B",
    filter: "grayscale(1) contrast(1.15) brightness(.9)",
    wash: null,
  },
  warm: {
    label: "Chaud tamisé",
    filter: "saturate(.55) sepia(.28) contrast(.92) brightness(.88)",
    wash: { blend: "soft-light", opacity: 0.3 },
  },
  natural: { label: "Naturel", filter: "none", wash: null },
  chrome: {
    label: "Chrome",
    filter: "grayscale(1) contrast(1.35) brightness(1.05)",
    wash: { blend: "color", opacity: 0.55 },
  },
};

/** Motion languages: how everything enters, reveals and moves. */
export const motions: Record<
  MotionId,
  {
    label: string;
    ease: [number, number, number, number];
    /** Seconds of a reveal. */
    duration: number;
    /** Opening: a wipe, a slow settle out of the dark, or a snap. */
    entrance: "cut" | "bloom" | "snap";
  }
> = {
  cut: {
    label: "Coupe",
    ease: [0.76, 0, 0.24, 1],
    duration: 0.8,
    entrance: "cut",
  },
  settle: {
    label: "Respiration",
    ease: [0.22, 1, 0.36, 1],
    duration: 1.4,
    entrance: "bloom",
  },
  snap: {
    label: "Impulsion",
    ease: [0.34, 1.56, 0.64, 1],
    duration: 0.55,
    entrance: "snap",
  },
};

export const shapes: Record<
  ShapeId,
  { label: string; radius: number; control: number }
> = {
  sharp: { label: "Net", radius: 0, control: 0 },
  soft: { label: "Doux", radius: 28, control: 18 },
  round: { label: "Rond", radius: 34, control: 999 },
};

export const paletteKeys: { key: keyof Palette; label: string }[] = [
  { key: "bg", label: "Fond nuit" },
  { key: "ink", label: "Texte nuit" },
  { key: "paper", label: "Fond jour" },
  { key: "inkOnPaper", label: "Texte jour" },
  { key: "accent", label: "Accent" },
  { key: "onAccent", label: "Texte sur accent" },
  { key: "muted", label: "Secondaire" },
  { key: "line", label: "Filets" },
];

/** `color` moved towards `target` by `amount` (0 to 1), in sRGB. */
export function towards(color: string, target: string, amount: number) {
  const channel = (hex: string, at: number) =>
    parseInt(hex.replace("#", "").slice(at, at + 2), 16);
  return `#${[0, 2, 4]
    .map((at) =>
      Math.round(
        channel(color, at) +
          (channel(target, at) - channel(color, at)) * amount,
      )
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`.toUpperCase();
}

/**
 * `color` as she chose it if it reads on `background` (4.5:1); otherwise
 * the closest tone towards `ink` that does (her hue kept as long as
 * possible), and as a last resort black or white.
 */
export function readableTone(color: string, background: string, ink: string) {
  for (let step = 0; step <= 20; step += 1) {
    const tone =
      step === 0 ? color.toUpperCase() : towards(color, ink, step / 20);
    if (contrast(tone, background) >= 4.5) return tone;
  }
  return readableOn(background, ["#FFFFFF", "#111111", "#000000"]);
}

/**
 * Secondary text on the day surface (descriptions, durations, notes): her
 * day ink softened towards the paper, then made readable. Computed, never
 * an opacity: whatever the palette, it reads.
 */
export const softOnPaper = (palette: Palette) =>
  readableTone(
    towards(palette.inkOnPaper, palette.paper, 0.32),
    palette.paper,
    palette.inkOnPaper,
  );

/**
 * An ink for text on `surface`: hers (`preferred`) if it reads (4.5:1);
 * otherwise her hue moved towards black or towards white, whichever reads
 * first (the smallest change), as a last resort pure black or white.
 */
export function inkOn(surface: string, preferred: string) {
  if (contrast(preferred, surface) >= 4.5) return preferred.toUpperCase();
  for (let step = 1; step <= 20; step += 1) {
    const candidates = ["#000000", "#FFFFFF"]
      .map((pole) => towards(preferred, pole, step / 20))
      .filter((tone) => contrast(tone, surface) >= 4.5)
      .sort((a, b) => contrast(b, surface) - contrast(a, surface));
    if (candidates.length) return candidates[0]!;
  }
  return readableOn(surface, ["#FFFFFF", "#000000"]);
}

/**
 * The service cards of the shelf (Alma): her day colour lifted towards
 * white, a surface of their own. Their inks are resolved on THIS surface,
 * not on the day colour it comes from.
 */
export const cardOnPaper = (palette: Palette) =>
  towards(palette.paper, "#FFFFFF", 0.3);
export const inkOnCard = (palette: Palette) =>
  inkOn(cardOnPaper(palette), palette.inkOnPaper);
/** Secondary text on a card: the card's ink softened, then readable. */
export const softOnCard = (palette: Palette) => {
  const card = cardOnPaper(palette);
  const ink = inkOnCard(palette);
  return readableTone(towards(ink, card, 0.32), card, ink);
};

/** The CSS variables a site renders with. */
export function cssVariables(tokens: {
  palette: Palette;
  type: TypePairId;
  shape: ShapeId;
}): CSSProperties {
  const type = typePairs[tokens.type];
  const shape = shapes[tokens.shape];
  const p = tokens.palette;
  return {
    "--u-bg": p.bg,
    "--u-ink": p.ink,
    "--u-paper": p.paper,
    "--u-ink-on-paper": p.inkOnPaper,
    "--u-muted": p.muted,
    "--u-soft-paper": softOnPaper(p),
    "--u-card": cardOnPaper(p),
    "--u-ink-card": inkOnCard(p),
    "--u-soft-card": softOnCard(p),
    "--u-line": p.line,
    "--u-accent": p.accent,
    "--u-on-accent": p.onAccent,
    "--t-display": type.display,
    "--t-body": type.body,
    "--t-detail": type.detail,
    "--t-display-weight": String(type.displayWeight),
    "--t-display-case": type.displayCase,
    "--t-display-tracking": type.displayTracking,
    "--s-radius": `${shape.radius}px`,
    "--s-control": `${shape.control}px`,
  } as CSSProperties;
}

/** The same, in the lettering of her living universe when she wears one. */
export function siteVariables({
  tokens,
  living,
}: Pick<SiteConfig, "tokens" | "living">): CSSProperties {
  if (!living) return cssVariables(tokens);
  const { paper } = livingTones(living);
  const { font, weight, upper, track, lead, scale } = livingLettering(living);
  return {
    ...cssVariables(tokens),
    "--t-display": `var(${font})`,
    "--t-body": "var(--font-alma-body)",
    "--t-detail": "var(--font-alma-body)",
    "--t-display-weight": String(weight),
    "--t-display-case": upper ? "uppercase" : "none",
    "--t-display-tracking": `${track}em`,
    "--l-paper": paper?.field ?? tokens.palette.bg,
    "--l-on-paper": paper?.ink ?? tokens.palette.ink,
    "--l-lead": lead,
    "--l-scale": scale,
  } as CSSProperties;
}

/** WCAG relative luminance of a #rrggbb colour. */
function luminance(hex: string) {
  const value = hex.replace("#", "");
  const channels = [0, 2, 4].map((start) => {
    const channel = parseInt(value.slice(start, start + 2), 16) / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

/** WCAG contrast ratio between two #rrggbb colours (1 to 21). */
export function contrast(a: string, b: string) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}

/** The first colour readable on `background` (4.5:1), else the best one. */
export function readableOn(background: string, candidates: string[]) {
  return (
    candidates.find((color) => contrast(color, background) >= 4.5) ??
    [...candidates].sort(
      (a, b) => contrast(b, background) - contrast(a, background),
    )[0]!
  );
}

/**
 * The least of `veil` (0 to 1) over any photo for `text` to read: no photo
 * is hidden more than its colours need (Higani point 130).
 */
export function veilStrength(text: string, veil: string, need = 4.5) {
  for (let strength = 0.4; strength < 1; strength += 0.02)
    if (
      ["#FFFFFF", "#000000"].every(
        (photo) => contrast(text, towards(photo, veil, strength)) >= need,
      )
    )
      return strength;
  return 1;
}

/** A button this close to what is behind it gets an outline: still a button. */
export const blendsIn = (fill: string, behind: string) =>
  contrast(fill, behind) < 1.6;

/**
 * The booking buttons' colours: her chosen colour (`tokens.cta`), or the
 * universe's own (`fallback`). The text is never chosen, it is computed:
 * on white, her accent if it reads (the white pill), else black or white.
 */
export function ctaColors(
  tokens: { palette: Palette; cta?: string },
  fallback: string,
) {
  const fill = tokens.cta ?? fallback;
  const { palette } = tokens;
  const candidates =
    fill.toLowerCase() === palette.accent.toLowerCase()
      ? [palette.onAccent, "#FFFFFF", "#111111", "#000000"]
      : fill.toUpperCase() === "#FFFFFF"
        ? [palette.accent, palette.bg, "#111111", "#000000"]
        : ["#FFFFFF", "#111111", "#000000"];
  return { fill, text: readableOn(fill, candidates) };
}
