import { flushSync } from "react-dom";

import { sweepPage } from "@/components/liquid-glass/glass-sweep";

import type { MotionPreference } from "../appearance";
import type { Finish } from "../finish";
import { buildHiganiGlassPreset } from "../liquid-glass/presets";
import type { StyleId } from "../palettes";
import { createInkMask, type InkOrigin } from "./ink-mask";

let active: { transition: ViewTransition; end: () => void } | undefined;
let revision = 0;

function readCurrentStyle(): StyleId {
  const attr = document.documentElement.getAttribute("data-style");
  if (
    attr === "classique" ||
    attr === "studio" ||
    attr === "ecrin" ||
    attr === "carnet"
  ) {
    return attr;
  }
  return "classique";
}

/** Show the two palettes with a Liquid Glass Sweep wave (falling back to the
 * ink edge mask when WebGL2 is unavailable). The setting itself uses the
 * existing save path, even if the browser skips the animation. */
export function revealTheme(
  target: Finish["lighting"] | "backdrop",
  motion: MotionPreference,
  origin: InkOrigin,
  update: () => void,
  settleMedia?: () => void,
) {
  const request = ++revision;
  active?.transition.skipTransition();
  active?.end();

  if (
    motion !== "standard" ||
    typeof document.startViewTransition !== "function" ||
    window.matchMedia(
      "(prefers-reduced-motion: reduce), (forced-colors: active)",
    ).matches
  ) {
    update();
    return;
  }

  const root = document.documentElement;
  const tone =
    target === "system"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : target;
  if (tone !== "backdrop" && getComputedStyle(root).colorScheme === tone) {
    update();
    return;
  }

  // Prefer the real WebGL2 Sweep wave calibrated to the active Higani universe.
  const effectiveMode =
    tone === "dark" || tone === "light"
      ? tone
      : getComputedStyle(root).colorScheme === "dark"
        ? "dark"
        : "light";
  const preset = buildHiganiGlassPreset(readCurrentStyle(), effectiveMode);
  const swept = sweepPage({
    at: { x: origin.x, y: origin.y },
    from: "center",
    work: Promise.resolve(),
    colors: preset.sweepColors,
    change: () => {
      if (request === revision) flushSync(update);
      else settleMedia?.();
    },
  });
  if (swept) return;

  const ink = createInkMask(origin);
  root.dataset.themeReveal = tone;
  const transition = document.startViewTransition(() => {
    // A skipped transition still invokes its callback. The latest click wins.
    if (request === revision) flushSync(update);
    else settleMedia?.();
  });
  let frame = 0;
  const end = () => {
    cancelAnimationFrame(frame);
    ink.remove();
    if (active?.transition !== transition) return;
    active = undefined;
    delete root.dataset.themeReveal;
  };
  active = { transition, end };

  void transition.ready.then(
    () => {
      if (active?.transition !== transition) return;
      const start = performance.now();
      function draw(now: number) {
        const progress = Math.max(0, Math.min(1, (now - start) / 850));
        ink.draw(progress);
        if (progress < 1) frame = requestAnimationFrame(draw);
      }
      frame = requestAnimationFrame(draw);
    },
    () => undefined,
  );
  void transition.finished.then(end, end);
}
