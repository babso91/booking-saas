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

type Runtime = typeof import("@/components/liquid-glass/glass-layer");
type GlassState = { runtime: Runtime; finish: Finish } | "initial" | null;
const Glass = createContext<GlassState>(null);

export function CrystalProvider({
  finish,
  children,
}: {
  finish: Finish | null;
  children: ReactNode;
}) {
  const [runtime, setRuntime] = useState<Runtime | "initial" | null>("initial");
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
    // Load once per provider, never from individual cards. Keep the same
    // CSS first frame during the fetch and until the canvas has painted.
    let active = true;
    const sync = () => {
      if (media.matches) {
        setRuntime(null);
        return;
      }
      void import("@/components/liquid-glass/glass-layer").then(
        (layer) => {
          if (active && !media.matches) setRuntime(layer);
        },
        () => {
          // A missing chunk must not take down the dashboard.
          if (active) setRuntime(null);
        },
      );
    };
    sync();
    media.addEventListener("change", sync);
    return () => {
      active = false;
      media.removeEventListener("change", sync);
    };
  }, [enabled]);
  const value = useMemo<GlassState>(() => {
    if (!enabled || !finish) return null;
    return runtime && runtime !== "initial" ? { runtime, finish } : runtime;
  }, [enabled, finish, runtime]);
  return <Glass.Provider value={value}>{children}</Glass.Provider>;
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
  const glass = useContext(Glass);
  if (glass === "initial")
    return kind === "card" ? (
      <span hidden aria-hidden="true" data-crystal-initial="" />
    ) : null;
  return glass ? <Surface kind={kind} {...glass} /> : null;
}

// A surface owns its own pixels. Preserve CSS until a frame is available,
// including after context loss. Prime the next screen before it enters view.
function Surface({
  kind,
  finish,
  runtime,
}: {
  kind: Kind;
  finish: Finish;
  runtime: Runtime;
}) {
  const { default: Layer, nearViewport, glassObserverOptions } = runtime;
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
  }, [nearViewport, glassObserverOptions]);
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
          ? finish.barColor ||
            (kind === "rail"
              ? "light-dark(var(--ink),var(--paper-raised))"
              : "var(--paper-raised)")
          : panel
            ? "var(--paper-raised)"
            : finish.glassColor
              ? `color-mix(in srgb, ${finish.glassColor} 24%, var(--paper-raised))`
              : "var(--paper-raised)",
        light,
        rim: light * 0.96,
        reflection: dock ? light : 0,
        mirror: 0,
        clearBlur: 0,
        clearBlurEdge: 1.2,
        dispersion: 0.1,
        cursorLight: !auto || dock,
        shadow: panel ? 0 : 0.32,
      }) as const,
    [
      kind,
      dock,
      panel,
      auto,
      light,
      finish.bend,
      finish.glassColor,
      finish.barColor,
    ],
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
          // The page scrolls under a bar: its words must not mix with the bar's.
          blur={dock ? 9 : finish.material === "frost" ? 6 : 0}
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
