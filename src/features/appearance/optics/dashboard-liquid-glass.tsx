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

type HostKind =
  | "dock"
  | "lens"
  | "overlay"
  | "card"
  | "signature-panel"
  | "tinted-button"
  | "button";

type GlassHostEntry = {
  id: string;
  shell: HTMLElement;
  portal: HTMLSpanElement;
  kind: HostKind;
};

const DOCK_SELECTOR = ".glass-dock, .glass-studio-dock, .liquid-rail";
const LENS_SELECTOR = ".pro-room-indicator";
const OVERLAY_SELECTOR =
  "[data-sheet], [data-agenda-menu], [role='menu'], [role='dialog'], [role='status']";
const CARD_SELECTOR = ".liquid-card, .glass-surface, .ecrin-object";
const SIGNATURE_PANEL_SELECTOR = ".glass-signature";
const TINTED_BUTTON_SELECTOR =
  "button.bg-signature, a.bg-signature, button.bg-ink, a.bg-ink, button.bg-on-signature, a.bg-on-signature";
const CONTROL_SELECTOR =
  "button:not(:disabled):not([role='switch']), summary, [role='tab'], [role='combobox'], a[class*='rounded-full'], a[class*='rounded-xl'], a[class*='rounded-2xl']";

const COMBINED_SELECTOR = `${DOCK_SELECTOR}, ${LENS_SELECTOR}, ${OVERLAY_SELECTOR}, ${CARD_SELECTOR}, ${SIGNATURE_PANEL_SELECTOR}, ${TINTED_BUTTON_SELECTOR}, ${CONTROL_SELECTOR}`;

const MAX_ACTIVE_HOSTS = 48;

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

function classifyHost(el: HTMLElement, rect: DOMRect): HostKind {
  if (el.matches(LENS_SELECTOR)) return "lens";
  if (el.matches(DOCK_SELECTOR)) return "dock";
  if (el.matches(OVERLAY_SELECTOR)) return "overlay";
  if (el.matches(TINTED_BUTTON_SELECTOR)) return "tinted-button";
  if (el.matches(SIGNATURE_PANEL_SELECTOR)) {
    return rect.width <= 360 && rect.height <= 88
      ? "tinted-button"
      : "signature-panel";
  }
  // Compact interactive buttons/links (including Écrin's circular monogram `.ecrin-object`)
  // behave like tactile Play-button crystal drops rather than static content cards.
  if (
    (el.tagName === "BUTTON" || el.tagName === "A") &&
    rect.width <= 360 &&
    rect.height <= 88
  ) {
    return "button";
  }
  if (el.matches(CARD_SELECTOR)) return "card";
  return "button";
}

function isVisualControlButton(el: HTMLElement, rect: DOMRect): boolean {
  const cls = typeof el.className === "string" ? el.className : "";

  // Never put glass buttons inside an already-glass navigation dock, Orbit tab bar, or room track.
  if (el.closest(DOCK_SELECTOR) && !el.matches(LENS_SELECTOR)) return false;
  if (el.closest(".format-tabs")) return false;
  if (el.closest("[data-room-track]") && !el.matches(LENS_SELECTOR))
    return false;

  // Never turn wide flat list rows (e.g. sheet menu links or agenda appointment rows)
  // into swollen glass drops; keep glass drops for compact buttons, icon touches, tabs,
  // comboboxes, button groups, and accordion summaries.
  if (
    rect.width > 380 &&
    el.tagName !== "SUMMARY" &&
    el.getAttribute("role") !== "combobox"
  ) {
    return false;
  }

  // Skip buttons inside open sheets/menus that are full-width flat navigation rows.
  if (el.closest("[data-sheet]") && rect.width > 240) {
    return false;
  }

  const cs = window.getComputedStyle(el);
  const radius = parseFloat(cs.borderTopLeftRadius) || 0;
  const hasVisibleChrome =
    radius >= 8 ||
    cls.includes("rounded") ||
    el.tagName === "SUMMARY" ||
    el.getAttribute("role") === "combobox" ||
    el.getAttribute("role") === "tab";
  if (!hasVisibleChrome) return false;

  // Skip bare unstyled inline text links/buttons (transparent bg, no border, not an icon button).
  // This intentionally preserves crisp watch-dial typography like Écrin's "Sarah Benali >" link.
  const bg = cs.backgroundColor;
  const borderW = parseFloat(cs.borderTopWidth) || 0;
  const isTransparentBg =
    !bg || bg === "rgba(0, 0, 0, 0)" || bg === "transparent";
  const isIconOnly =
    el.querySelector("svg") !== null &&
    (el.textContent?.trim().length ?? 0) === 0;
  if (
    isTransparentBg &&
    borderW === 0 &&
    !isIconOnly &&
    el.tagName !== "SUMMARY" &&
    el.getAttribute("role") !== "tab" &&
    el.getAttribute("role") !== "combobox"
  ) {
    return false;
  }

  return true;
}

function shouldAttachGlass(el: HTMLElement): { ok: boolean; kind?: HostKind } {
  if (!el.isConnected) return { ok: false };
  // Never double-attach onto elements already managed by standalone Liquid Glass components.
  if (
    el.hasAttribute("data-glass-host") &&
    !el.hasAttribute("data-glass-shell")
  ) {
    return { ok: false };
  }
  if (el.hasAttribute("data-glass-portal")) return { ok: false };

  const tag = el.tagName;
  // Never attach WebGL2 portals to void/replaced/form controls that cannot host child elements.
  if (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    tag === "IMG" ||
    tag === "SVG"
  ) {
    return { ok: false };
  }

  const rect = el.getBoundingClientRect();
  if (rect.width < 28 || rect.height < 24) return { ok: false };

  const kind = classifyHost(el, rect);

  if (kind === "button" && !isVisualControlButton(el, rect)) {
    return { ok: false };
  }

  // Avoid nesting card/overlay glass inside another card/dock/hero glass.
  if (kind === "card") {
    const parentCard = el.parentElement?.closest(
      `${DOCK_SELECTOR}, ${CARD_SELECTOR}, ${OVERLAY_SELECTOR}, ${SIGNATURE_PANEL_SELECTOR}`,
    );
    if (parentCard) return { ok: false };
  }

  // Avoid nesting button glass inside another button/link.
  if (kind === "button" || kind === "tinted-button") {
    const parentBtn = el.parentElement?.closest("button, a");
    if (parentBtn) return { ok: false };
  }

  return { ok: true, kind };
}

function opticsFor(
  kind: HostKind,
  isDark: boolean,
): {
  material: "clear" | "tinted";
  tint: number;
  blur: number;
  swell: boolean;
  pull: boolean;
  optics: GlassOptics;
} {
  // Large signature hero panel (Studio "Maintenant"): tinted liquid glass bevel & cursor light,
  // intentionally still (no swell/pull on a full-width hero banner).
  if (kind === "signature-panel") {
    return {
      material: "tinted",
      tint: 0.85,
      blur: 0,
      swell: false,
      pull: false,
      optics: {
        bendMode: "edge",
        refraction: 1.2,
        dispersion: 0.22,
        light: 1.15,
        rim: 1.25,
        fresnel: 1.35,
        reflection: 1.25,
        caustic: 1.15,
        cursorLight: true,
        shadow: 0.8,
      },
    };
  }

  // Solid primary CTA / contrast pill / avatar (`bg-signature`, `bg-ink`, `bg-on-signature`):
  // glossy tinted liquid-glass button that keeps high-contrast text and swells/pulls tactilely.
  if (kind === "tinted-button") {
    return {
      material: "tinted",
      tint: 0.85,
      blur: 0,
      swell: true,
      pull: true,
      optics: {
        bendMode: "edge",
        refraction: 1.3,
        dispersion: 0.26,
        light: 1.2,
        rim: 1.3,
        fresnel: 1.35,
        reflection: 1.3,
        caustic: 1.2,
        cursorLight: true,
        shadow: 0.75,
      },
    };
  }

  // Travelling tab / room indicator pill: pure crystal magnifying lens (GlassLens style).
  if (kind === "lens") {
    return {
      material: "clear",
      tint: isDark ? 0.12 : 0.08,
      blur: 0,
      swell: false,
      pull: false,
      optics: {
        bendMode: "edge",
        tintColor: "#ffffff",
        refraction: 1.55,
        magnify: 0.14,
        dispersion: 0.38,
        clearBlur: 0.1,
        clearBlurEdge: 1.3,
        saturation: 1.65,
        light: 1.2,
        rim: 1.35,
        fresnel: 1.45,
        reflection: 1.35,
        caustic: 1.25,
        mirror: 1.25,
        cursorLight: true,
        shadow: 0.55,
      },
    };
  }

  // Buttons, icon touches, tabs, comboboxes, accordion summaries: true crystal-clear transparent
  // liquid-glass drop matching the Play button on liquidglass.onemorethink.dev (blur=0, swells & pulls).
  if (kind === "button") {
    return {
      material: "clear",
      tint: isDark ? 0.1 : 0.08,
      blur: 0,
      swell: true,
      pull: true,
      optics: {
        bendMode: "edge",
        tintColor: isDark ? "#1a1824" : "#ffffff",
        refraction: 1.45,
        dispersion: 0.35,
        clearBlur: 0.12,
        clearBlurEdge: 1.5,
        saturation: 1.65,
        light: 1.18,
        rim: 1.35,
        fresnel: 1.4,
        reflection: 1.32,
        caustic: 1.22,
        mirror: 1.25,
        cursorLight: true,
        shadow: 0.68,
      },
    };
  }

  // Floating navigation docks & rails: transparent crystal glass bending everything scrolling under it.
  if (kind === "dock") {
    return {
      material: "clear",
      tint: isDark ? 0.16 : 0.14,
      blur: 0,
      swell: false,
      pull: false,
      optics: {
        bendMode: "edge",
        tintColor: isDark ? "#161420" : "#ffffff",
        refraction: 1.5,
        dispersion: 0.34,
        clearBlur: 0.18,
        clearBlurEdge: 1.65,
        saturation: 1.65,
        light: 1.12,
        rim: 1.32,
        fresnel: 1.38,
        reflection: 1.28,
        caustic: 1.18,
        mirror: 1.25,
        cursorLight: true,
        shadow: 0.85,
      },
    };
  }

  // Overlays (sheets, menus, dropdowns, popovers, dialogs, toasts): crystal-clear glass
  // elevated over the dashboard with slightly higher readability tint.
  if (kind === "overlay") {
    return {
      material: "clear",
      tint: isDark ? 0.28 : 0.24,
      blur: 0,
      swell: false,
      pull: false,
      optics: {
        bendMode: "edge",
        tintColor: isDark ? "#161420" : "#ffffff",
        refraction: 1.4,
        dispersion: 0.3,
        clearBlur: 0.28,
        clearBlurEdge: 1.85,
        saturation: 1.55,
        light: 1.08,
        rim: 1.28,
        fresnel: 1.32,
        reflection: 1.22,
        caustic: 1.12,
        mirror: 1.2,
        cursorLight: true,
        shadow: 0.9,
      },
    };
  }

  // Cards (`.liquid-card`, `.ecrin-object`, `.glass-surface`): transparent crystal glass
  // (blur=0 — prismatic rim & cursor light, light enough tint to see right through while ink stays crisp).
  return {
    material: "clear",
    tint: isDark ? 0.2 : 0.16,
    blur: 0,
    swell: false,
    pull: false,
    optics: {
      bendMode: "edge",
      tintColor: isDark ? "#181522" : "#ffffff",
      refraction: 1.38,
      dispersion: 0.28,
      clearBlur: 0.22,
      clearBlurEdge: 1.8,
      saturation: 1.55,
      light: 1.08,
      rim: 1.28,
      fresnel: 1.32,
      reflection: 1.22,
      caustic: 1.12,
      mirror: 1.18,
      cursorLight: true,
      shadow: 0.72,
    },
  };
}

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

/**
 * Real transparent WebGL2 Liquid Glass runtime for all 4 Higani dashboard shells
 * (Classique, Studio, Écrin, Carnet).
 *
 * Mounted inside `AppearanceProvider` exclusively when `appearance.mode === "glass"`.
 * Each surface receives an isolated pure-DOM portal container (`data-glass-portal`) so
 * React 19 never portals directly into a React element with string children, and computed
 * `position` is never clobbered on absolute/fixed rails (e.g. Orbit `.tab-base.liquid-rail`).
 *
 * Graceful fallback: disabled automatically when WebGL2 is unavailable,
 * `motion === "none"`, or the user prefers reduced motion/transparency.
 */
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
    const owned = new Map<HTMLElement, HTMLSpanElement>();

    const cleanupShell = (shell: HTMLElement, portal: HTMLSpanElement) => {
      portal.remove();
      shell.removeAttribute("data-glass-shell");
      shell.removeAttribute("data-glass-static");
    };

    const syncHosts = () => {
      raf = 0;
      const root = document.querySelector("[data-appearance][data-glass]");
      if (!root) {
        for (const [shell, portal] of owned) {
          cleanupShell(shell, portal);
        }
        owned.clear();
        setHosts([]);
        return;
      }

      const found: GlassHostEntry[] = [];
      const seen = new Set<HTMLElement>();
      const candidates =
        document.querySelectorAll<HTMLElement>(COMBINED_SELECTOR);

      // Prioritize docks, tab lenses, overlays, signature hero, cards, tinted CTAs, then controls.
      const prioritized: Array<{
        el: HTMLElement;
        kind: HostKind;
        priority: number;
      }> = [];
      for (const el of candidates) {
        if (!root.contains(el) && !el.matches(OVERLAY_SELECTOR)) {
          continue;
        }
        const check = shouldAttachGlass(el);
        if (!check.ok || !check.kind) continue;
        const kind = check.kind;
        const priority =
          kind === "dock"
            ? 0
            : kind === "lens"
              ? 1
              : kind === "overlay"
                ? 2
                : kind === "signature-panel"
                  ? 3
                  : kind === "card"
                    ? 4
                    : kind === "tinted-button"
                      ? 5
                      : 6;
        prioritized.push({ el, kind, priority });
      }

      prioritized.sort((a, b) => a.priority - b.priority);

      for (const { el, kind } of prioritized) {
        if (found.length >= MAX_ACTIVE_HOSTS) break;
        if (seen.has(el)) continue;

        seen.add(el);
        const id = idOf(el);
        let portal = owned.get(el);
        if (!portal) {
          const cs = window.getComputedStyle(el);
          if (cs.position === "static") {
            el.setAttribute("data-glass-static", "");
          }
          el.setAttribute("data-glass-shell", id);

          portal = document.createElement("span");
          portal.setAttribute("data-glass-portal", "");
          portal.setAttribute("data-glass-host", "");
          portal.setAttribute("aria-hidden", "true");
          if (kind === "signature-panel" || kind === "tinted-button") {
            portal.style.backgroundColor = cs.backgroundColor;
          }
          el.prepend(portal);
          owned.set(el, portal);
        } else if (kind === "signature-panel" || kind === "tinted-button") {
          // Keep tinted portal fill synced across theme/style switches.
          if (!portal.hasAttribute("data-glass-ready")) {
            portal.style.backgroundColor =
              window.getComputedStyle(el).backgroundColor;
          }
        }

        found.push({
          id,
          shell: el,
          portal,
          kind,
        });
      }

      for (const [shell, portal] of Array.from(owned.entries())) {
        if (!seen.has(shell)) {
          cleanupShell(shell, portal);
          owned.delete(shell);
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
      attributeFilter: ["class", "data-sheet", "data-agenda-menu", "role"],
    });
    window.addEventListener("resize", schedule, { passive: true });

    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("resize", schedule);
      for (const [shell, portal] of owned) {
        cleanupShell(shell, portal);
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
            pull={cfg.pull}
            trigger={`[data-glass-shell="${host.id}"]`}
            except={
              host.kind === "dock"
                ? `.format-tabs, [data-glass-shell="${host.id}"]`
                : `[data-glass-shell="${host.id}"]`
            }
            optics={cfg.optics}
          />,
          host.portal,
        );
      })}
    </>
  );
}
