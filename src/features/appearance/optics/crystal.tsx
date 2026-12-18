"use client";
import {
  createContext,
  useLayoutEffect,
  useMemo,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Finish } from "../finish";

import Layer, {
  glassObserverOptions,
  nearViewport,
} from "@/components/liquid-glass/glass-layer";
const Glass = createContext<Finish | "initial" | null>(null);
export function CrystalProvider({
  finish,
  children,
}: {
  finish: Finish | null;
  children: ReactNode;
}) {
  const [supported, setSupported] = useState<boolean | "initial">("initial");
  const enabled = !!finish && finish.quality !== "eco";
  useLayoutEffect(() => {
    if (
      !enabled ||
      !window.matchMedia ||
      !window.IntersectionObserver ||
      !window.WebGL2RenderingContext
    )
      return;
    const media = window.matchMedia(
      "(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (forced-colors: active)",
    );
    const sync = () => setSupported(!media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [enabled]);
  // The server can paint card edges without waiting for a WebGL context.
  const material = supported === "initial" ? "initial" : finish;
  return (
    <Glass.Provider value={enabled && supported ? material : null}>
      {children}
    </Glass.Provider>
  );
}

type Kind =
  | "card"
  | "rail"
  | "dock"
  | "button"
  | "solid"
  | "panel"
  | "dial"
  | "lens"
  | "select";
export function Crystal({ kind = "card" }: { kind?: Kind }) {
  const finish = useContext(Glass);
  if (finish === "initial")
    return kind === "card" ? (
      <span hidden aria-hidden="true" data-crystal-initial="" />
    ) : null;
  return finish ? <Surface kind={kind} finish={finish} /> : null;
}

// A surface owns its own pixels. Preserve CSS until a frame is available,
// including after context loss. Prime the next screen before it enters view.
function Surface({ kind, finish }: { kind: Kind; finish: Finish }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // The outer material already covers embedded controls.
    if (el.parentElement?.parentElement?.closest(":has(> [data-crystal])"))
      return;
    // Keep an already painted short list warm. Long directories must
    // release their offscreen canvases as they grow.
    if (nearViewport(el)) setVisible(true);
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) setVisible(true);
      else if ((el.parentElement?.parentElement?.childElementCount ?? 0) >= 30)
        setVisible(false);
    }, glassObserverOptions(el));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const dock = kind === "dock" || kind === "rail";
  const panel = kind === "panel";
  const solid = kind === "solid" || kind === "lens";
  const auto = finish.quality !== "high";
  // Cards slide over a stationary wallpaper. Cache a short strip above
  // and below them so small scrolls only shift the sample.
  const followBackdrop = kind === "card" && finish.backdrop !== "plain";
  const tint = 1 - (finish.transparency ?? 78) / 100;
  const light = finish.reflections ?? 1;
  // GlassLayer repaints whenever the optics object changes. Keep it stable
  // across unrelated renders of the agenda (clock, form, selection).
  const optics = useMemo(
    () =>
      ({
        bendMode: kind === "dial" ? "bezel" : "edge",
        refraction: finish.bend ?? 1.2,
        tintColor: dock
          ? kind === "rail"
            ? "light-dark(var(--ink),var(--paper-raised))"
            : "var(--paper-raised)"
          : panel
            ? "var(--paper-raised)"
            : finish.glassColor
              ? `color-mix(in srgb, ${finish.glassColor} 24%, var(--paper-raised))`
              : "var(--paper-raised)",
        light,
        rim: light * 0.96,
        reflection: light,
        mirror: 0,
        clearBlur: 0,
        clearBlurEdge: 1.2,
        dispersion: 0.1,
        cursorLight: !auto || dock,
        shadow: panel ? 0 : 0.32,
      }) as const,
    [kind, dock, panel, auto, light, finish.bend, finish.glassColor],
  );
  return (
    <span
      aria-hidden="true"
      ref={ref}
      data-crystal={kind}
      data-glass-host=""
      data-glass-skip=""
    >
      {visible && (
        <Layer
          revealMs={kind === "card" ? 340 : kind === "solid" ? 220 : 0}
          material={solid ? "tinted" : "clear"}
          tint={
            panel
              ? Math.max(0.94, tint)
              : dock
                ? Math.max(0.8, tint)
                : finish.material === "tinted"
                  ? Math.max(0.52, tint)
                  : tint
          }
          blur={finish.material === "frost" ? 6 : 0}
          swell={kind === "button"}
          trigger={kind === "button" ? "button" : undefined}
          pull={false}
          slack={followBackdrop ? { y: 160, fixedWidth: true } : 0}
          backdrop=".glass-ground"
          except={
            dock
              ? ".format-tabs,.glass-dock,.glass-studio-dock,[data-sheet]"
              : ".glass-ground > *"
          }
          optics={optics}
        />
      )}
    </span>
  );
}
