import type { CSSProperties } from "react";

import type { GlassOptics } from "@/components/liquid-glass";
import { paletteFor } from "@/features/appearance/appearance";
import type { Mode, StyleId } from "@/features/appearance/palettes";

export type SweepPalette4 = [string, string, string, string];

export type HiganiGlassUniversePreset = {
  style: StyleId;
  label: string;
  tagline: string;
  mode: Mode;
  accentHex: string;
  sweepColors: SweepPalette4;
  sceneBackground: string;
  orbColors: [string, string, string];
  cardOptics: GlassOptics;
  cardTint: number;
  cardBlur: number;
  cssVars: CSSProperties;
};

const UNIVERSE_META: Record<
  StyleId,
  {
    label: string;
    tagline: string;
    sweepLight: SweepPalette4;
    sweepDark: SweepPalette4;
    orbsLight: [string, string, string];
    orbsDark: [string, string, string];
  }
> = {
  classique: {
    label: "Classique",
    tagline: "Atelier chaud, verre cristallin & reflets bois de rose",
    sweepLight: ["#7c3a2d", "#97493a", "#d9927c", "#f9ece4"],
    sweepDark: ["#3b1a14", "#b45946", "#e49e88", "#fdeee6"],
    orbsLight: ["#e7b7a0", "#f4d7c4", "#d9a98e"],
    orbsDark: ["#7c3a2d", "#4a241d", "#9c4d3a"],
  },
  studio: {
    label: "Studio",
    tagline: "Éditorial vif, verre optique tendu & accent signature",
    sweepLight: ["#1d3557", "#2b59c3", "#6495ff", "#dce8ff"],
    sweepDark: ["#12213a", "#3b71f0", "#7ba6ff", "#e5efff"],
    orbsLight: ["#8fb3ff", "#c7d8ff", "#a9c5ff"],
    orbsDark: ["#24489e", "#172d63", "#416ee0"],
  },
  ecrin: {
    label: "Écrin",
    tagline: "Joaillerie nocturne, prisme améthyste & halo nacré",
    sweepLight: ["#4c2a6a", "#7a44a8", "#b98de0", "#f2e8fc"],
    sweepDark: ["#28143b", "#8a4fc2", "#c598ed", "#f5ecff"],
    orbsLight: ["#c9a4eb", "#e3cff7", "#b596db"],
    orbsDark: ["#633294", "#351b54", "#8d52c7"],
  },
  carnet: {
    label: "Carnet",
    tagline: "Papier lin lumineux, encre douce & loupe de lecture",
    sweepLight: ["#4a4035", "#7a6855", "#bda890", "#f5efe6"],
    sweepDark: ["#2b241d", "#8d7963", "#cbb79f", "#f7f1e8"],
    orbsLight: ["#d8c7b2", "#eadfd0", "#c9b59d"],
    orbsDark: ["#635342", "#3a3026", "#87735d"],
  },
};

export const GLASS_UNIVERSE_IDS: StyleId[] = [
  "classique",
  "studio",
  "ecrin",
  "carnet",
];

/**
 * Builds the complete Liquid Glass preset (WebGL2 optics, Sweep 4-stop colors,
 * ambient backdrop scene, and Higani semantic CSS vars) for a given dashboard
 * universe and lighting mode.
 */
export function buildHiganiGlassPreset(
  style: StyleId,
  mode: Mode,
): HiganiGlassUniversePreset {
  const palette = paletteFor(style, "atelier", mode, null);
  const meta = UNIVERSE_META[style];
  const isDark = mode === "dark";

  const cssVars = {
    "--paper": palette.paper,
    "--paper-raised": palette.paperRaised,
    "--sand": palette.sand,
    "--sand-deep": palette.sandDeep,
    "--line": palette.line,
    "--line-strong": palette.lineStrong,
    "--ink": palette.ink,
    "--ink-soft": palette.inkSoft,
    "--ink-muted": palette.inkMuted,
    "--accent": palette.accent,
    "--accent-strong": palette.accentStrong,
    "--accent-soft": palette.accentSoft,
    "--signature": palette.signature,
    "--on-signature": palette.onSignature,
    "--success": palette.success,
    "--success-soft": palette.successSoft,
    "--success-strong": palette.successStrong,
    "--danger": palette.danger,
    "--danger-soft": palette.dangerSoft,
    "--danger-strong": palette.dangerStrong,
    "--warning": palette.warning,
    "--warning-soft": palette.warningSoft,
    "--warning-strong": palette.warningStrong,
    "--shadow-rgb": palette.shadowRgb,
    "--background": palette.paper,
    "--foreground": palette.ink,
    colorScheme: mode,
  } as CSSProperties;

  const orbs = isDark ? meta.orbsDark : meta.orbsLight;
  const sceneBackground = isDark
    ? `radial-gradient(ellipse 68% 48% at 14% 12%, ${orbs[0]}88 0%, transparent 66%), radial-gradient(ellipse 56% 44% at 86% 24%, ${orbs[2]}70 0%, transparent 64%), radial-gradient(ellipse 62% 50% at 52% 84%, ${orbs[1]}66 0%, transparent 70%), linear-gradient(155deg, ${palette.paper} 0%, ${palette.sand} 52%, ${palette.paper} 100%)`
    : `radial-gradient(ellipse 72% 48% at 12% 10%, ${orbs[0]}99 0%, transparent 65%), radial-gradient(ellipse 58% 44% at 88% 22%, ${orbs[2]}85 0%, transparent 62%), radial-gradient(ellipse 64% 52% at 48% 86%, ${orbs[1]}99 0%, transparent 68%), linear-gradient(150deg, ${palette.paper} 0%, ${palette.sand} 50%, ${palette.paper} 100%)`;

  return {
    style,
    label: meta.label,
    tagline: meta.tagline,
    mode,
    accentHex: palette.accent,
    sweepColors: isDark ? meta.sweepDark : meta.sweepLight,
    sceneBackground,
    orbColors: orbs,
    cardTint: isDark ? 0.56 : 0.78,
    cardBlur: 5,
    cardOptics: {
      tintColor: isDark ? "#1a1722" : "#ffffff",
      borderColor: isDark ? "#ffffff" : "#ffffff",
      borderAlpha: isDark ? 0.36 : 0.78,
      borderWidth: 1.05,
      refraction: 1.15,
      saturation: 1.55,
      dispersion: 0.08,
      light: 0.28,
      cursorLight: true,
    },
    cssVars,
  };
}
