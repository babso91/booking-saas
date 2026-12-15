import type { Metadata } from "next";

import { HiganiLiquidGlassShowcase } from "@/features/appearance/liquid-glass/higani-glass-showcase";

export const metadata: Metadata = {
  title: "Aperçu Liquid Glass WebGL2 — Higani",
  robots: { index: false },
};

export default function LiquidGlassPreviewPage() {
  return <HiganiLiquidGlassShowcase />;
}
