"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import {
  GlassLayer,
  GlassStyles,
  type GlassOptics,
} from "@/components/liquid-glass";
import type { MotionPreference } from "../appearance";
import type { StyleId } from "../palettes";

type HostKind = "dock" | "card" | "signature";

type GlassHostEntry = {
  id: string;
  element: HTMLElement;
  kind: HostKind;
};

const DOCK_SELECTOR = ".glass-dock, .glass-studio-dock, .liquid-rail";
const CARD_SELECTOR =
  ".liquid-card, .glass-surface, .ecrin-object, [data-sheet], [data-agenda-menu]";
const SIGNATURE_SELECTOR = ".glass-signature";
const COMBINED_SELECTOR = `${DOCK_SELECTOR}, ${CARD_SELECTOR}, ${SIGNATURE_SELECTOR}`;

const MAX_ACTIVE_HOSTS = 24;

let nextHostId = 1;
const elementIds = new WeakMap<HTMLElement, string>();

function idOf(el: HTMLElement): string {
  let id = elementIds.get(el);
  if (!id) {
    id = `hg-gl-${nextHostId++}`;
    elementIds.set(el, id);
  }
  return id;
}

function classifyHost(el: HTMLElement): HostKind {
  if (el.matches(DOCK_SELECTOR)) return "dock";
  if (el.matches(SIGNATURE_SELECTOR)) return "signature";
  return "card";
}

function shouldAttachGlass(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  // Never double-attach onto elements already managed by a standalone GlassCard/GlassButton.
  if (el.hasAttribute("data-glass-host") && !elementIds.has(el)) return false;
  // Skip tiny decorative or form primitives.
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return false;
  const rect = el.getBoundingClientRect();
  if (rect.width < 36 || rect.height < 24) return false;
  // Avoid stacking a card WebGL2 canvas inside another card WebGL2 canvas (keeps 60 fps and sharp text).
  const parentHost = el.parentElement?.closest(
    `${DOCK_SELECTOR}, ${CARD_SELECTOR}`,
  );
  if (parentHost && !el.matches(SIGNATURE_SELECTOR)) return false;
  return true;
}

function opticsFor(
  kind: HostKind,
  isDark: boolean,
): {
  material: "clear" | "tinted";
  tint: number;
  blur: number;
  swell: boolean;
  optics: GlassOptics;
} {
  if (kind === "signature") {
    return {
      material: "tinted",
      tint: 0.9,
      blur: 0,
      swell: true,
      optics: {
        light: 0.55,
        cursorLight: true,
        shadow: 0.6,
        refraction: 1.0,
      },
    };
  }

  if (kind === "dock") {
    return {
      material: "clear",
      tint: isDark ? 0.44 : 0.64,
      blur: 3.5,
      swell: false,
      optics: {
        bendMode: "bezel",
        tintColor: isDark ? "#181620" : "#ffffff",
        borderColor: "#ffffff",
        borderAlpha: isDark ? 0.34 : 0.78,
        borderWidth: 1.1,
        refraction: 1.65,
        dispersion: 0.28,
        rimShine: 0.65,
        saturation: 1.6,
        light: 0.35,
        cursorLight: true,
        shadow: 0.65,
      },
    };
  }

  // Card / sheet / menu panel
  return {
    material: "clear",
    tint: isDark ? 0.52 : 0.74,
    blur: 4.5,
    swell: false,
    optics: {
      bendMode: "radial",
      tintColor: isDark ? "#1a1722" : "#ffffff",
      borderColor: "#ffffff",
      borderAlpha: isDark ? 0.32 : 0.76,
      borderWidth: 1.05,
      refraction: 1.2,
      bendDepth: 0.75,
      bendCurve: 10,
      dispersion: 0.1,
      saturation: 1.55,
      light: 0.28,
      cursorLight: true,
      shadow: 0.45,
    },
  };
}

/**
 * Automatic WebGL2 Liquid Glass runtime for all 4 real Higani dashboard shells
 * (Classique, Studio, Écrin, Carnet).
 *
 * Mounted inside `AppearanceProvider` exclusively when `appearance.mode === "glass"`.
 * Discovers real dashboard glass surfaces (`.glass-dock`, `.glass-studio-dock`,
 * `.liquid-rail`, `.liquid-card`, `.glass-surface`, `.ecrin-object`, `[data-sheet]`,
 * `.glass-signature`) and portals a live MIT WebGL2 `<GlassLayer />` into each one.
 *
 * Graceful fallback: disabled automatically when WebGL2 is unavailable,
 * `motion === "none"`, or the user prefers reduced motion/transparency — leaving
 * the existing CSS/SVG glass look untouched.
 */
function subscribeSystemDark(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function getSystemDarkSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function DashboardLiquidGlass({
  style,
  lighting,
  motion,
}: {
  style: StyleId;
  lighting: "light" | "dark" | "system";
  motion: MotionPreference;
}) {
  const [hosts, setHosts] = useState<GlassHostEntry[]>([]);
  const systemDark = useSyncExternalStore(
    subscribeSystemDark,
    getSystemDarkSnapshot,
    () => false,
  );
  const isDark = lighting === "dark" || (lighting === "system" && systemDark);

  useEffect(() => {
    if (motion === "none") return;

    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (forced-colors: active)",
    );
    if (reduced.matches) return;

    let raf = 0;
    const owned = new Set<HTMLElement>();

    const syncHosts = () => {
      raf = 0;
      const root = document.querySelector("[data-appearance][data-glass]");
      if (!root) {
        for (const el of owned) {
          el.removeAttribute("data-glass-host");
        }
        owned.clear();
        setHosts([]);
        return;
      }

      const found: GlassHostEntry[] = [];
      const seen = new Set<HTMLElement>();
      const candidates =
        document.querySelectorAll<HTMLElement>(COMBINED_SELECTOR);

      for (const el of candidates) {
        if (found.length >= MAX_ACTIVE_HOSTS) break;
        // Only attach inside the active appearance root or portaled sheets/menus on body.
        if (
          !root.contains(el) &&
          !el.matches("[data-sheet], [data-agenda-menu]")
        ) {
          continue;
        }
        if (!shouldAttachGlass(el)) continue;

        seen.add(el);
        if (!owned.has(el)) {
          el.setAttribute("data-glass-host", "");
          owned.add(el);
        }
        found.push({
          id: idOf(el),
          element: el,
          kind: classifyHost(el),
        });
      }

      for (const el of Array.from(owned)) {
        if (!seen.has(el)) {
          el.removeAttribute("data-glass-host");
          owned.delete(el);
        }
      }

      setHosts((prev) => {
        if (
          prev.length === found.length &&
          prev.every(
            (item, idx) =>
              item.id === found[idx]?.id && item.kind === found[idx]?.kind,
          )
        ) {
          return prev;
        }
        return found;
      });
    };

    const schedule = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(syncHosts);
    };

    schedule();

    const observer = new MutationObserver(schedule);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "data-sheet", "data-agenda-menu"],
    });
    window.addEventListener("resize", schedule, { passive: true });

    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("resize", schedule);
      for (const el of owned) {
        el.removeAttribute("data-glass-host");
      }
      owned.clear();
    };
  }, [style, lighting, motion]);

  if (motion === "none") return null;

  return (
    <>
      <GlassStyles />
      {hosts.map((host) => {
        const cfg = opticsFor(host.kind, isDark);
        return createPortal(
          <GlassLayer
            key={`${host.id}-${style}-${isDark ? "d" : "l"}`}
            material={cfg.material}
            tint={cfg.tint}
            blur={cfg.blur}
            swell={cfg.swell}
            pull={false}
            optics={cfg.optics}
          />,
          host.element,
        );
      })}
    </>
  );
}
