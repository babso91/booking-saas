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
  | "floating-bar"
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
  "[data-sheet], [data-agenda-menu], [role='menu'], [role='dialog']";
const FLOATING_TOAST_SELECTOR = "[role='status']";
const CARD_SELECTOR = ".liquid-card, .glass-surface, .ecrin-object";
const SIGNATURE_PANEL_SELECTOR = ".glass-signature";
const TINTED_BUTTON_SELECTOR =
  "button.bg-signature, a.bg-signature, button.bg-ink, a.bg-ink, button.bg-on-signature, a.bg-on-signature";
const CONTROL_SELECTOR =
  "button:not(:disabled):not([role='switch']), summary, [role='tab'], [role='combobox'], a[class*='rounded-full'], a[class*='rounded-xl'], a[class*='rounded-2xl']";

const COMBINED_SELECTOR = `${DOCK_SELECTOR}, ${LENS_SELECTOR}, ${OVERLAY_SELECTOR}, ${FLOATING_TOAST_SELECTOR}, ${CARD_SELECTOR}, ${SIGNATURE_PANEL_SELECTOR}, ${TINTED_BUTTON_SELECTOR}, ${CONTROL_SELECTOR}`;

// Balanced GPU host cap: keeps every visible dock, floating bar, hero, card and
// key control in crisp WebGL2 crystal glass without exhausting GPU textures.
const MAX_ACTIVE_HOSTS = 26;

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

function isInsideFixedContainer(el: HTMLElement): boolean {
  let cur: HTMLElement | null = el;
  while (cur && cur !== document.body) {
    if (window.getComputedStyle(cur).position === "fixed") return true;
    cur = cur.parentElement;
  }
  return false;
}

function classifyHost(el: HTMLElement, rect: DOMRect): HostKind {
  if (el.matches(LENS_SELECTOR)) return "lens";
  if (el.matches(DOCK_SELECTOR)) return "dock";
  if (
    el.matches(OVERLAY_SELECTOR) ||
    (el.matches(FLOATING_TOAST_SELECTOR) && isInsideFixedContainer(el))
  ) {
    return "overlay";
  }
  if (el.matches(TINTED_BUTTON_SELECTOR)) return "tinted-button";
  if (el.matches(SIGNATURE_PANEL_SELECTOR)) {
    return rect.width <= 360 && rect.height <= 88
      ? "tinted-button"
      : "signature-panel";
  }
  // Floating compact pill bars (e.g. Écrin's mobile floating date strip) sit directly
  // above scrolling appointment text and need crisp crystal separation without text collision.
  if (
    el.matches(CARD_SELECTOR) &&
    el.tagName !== "BUTTON" &&
    el.tagName !== "A" &&
    rect.height <= 76 &&
    rect.width >= 200 &&
    isInsideFixedContainer(el)
  ) {
    return "floating-bar";
  }
  // Compact interactive buttons/links (including Écrin's circular monogram `.ecrin-object`)
  // behave like tactile Play-button crystal drops rather than static content cards.
  if (
    (el.tagName === "BUTTON" || el.tagName === "A") &&
    rect.width <= 340 &&
    rect.height <= 88
  ) {
    return "button";
  }
  if (el.matches(CARD_SELECTOR)) return "card";
  return "button";
}

function isPercentagePositionedCalendarCell(el: HTMLElement): boolean {
  // Week-view calendar appointments are positioned with inline percentage top/height
  // inside dense 7-column time grids: putting 25 tiny WebGL2 canvases inside a dense
  // week grid hurts legibility (bleeding hour lines) and GPU frame rate.
  return (
    el.tagName === "BUTTON" &&
    Boolean(el.style.top?.endsWith("%") && el.style.height?.endsWith("%"))
  );
}

function isVisualControlButton(el: HTMLElement, rect: DOMRect): boolean {
  const cls = typeof el.className === "string" ? el.className : "";

  // Never nest clear glass buttons inside docks, Orbit bars, room tracks, overlays,
  // date strips, or segmented groups (prevents double-bevels & warped close buttons).
  if (el.closest(DOCK_SELECTOR) && !el.matches(LENS_SELECTOR)) return false;
  if (el.closest(".format-tabs")) return false;
  if (el.closest("[data-room-track]") && !el.matches(LENS_SELECTOR))
    return false;
  if (el.closest(OVERLAY_SELECTOR)) return false;
  if (el.closest("[role='group']")) return false;

  // Never nest glass buttons inside compact glass cards/bars (e.g. `<` and `>` inside
  // Écrin's floating date pill `.ecrin-object`).
  const parentCard = el.parentElement?.closest<HTMLElement>(CARD_SELECTOR);
  if (parentCard) {
    const pr = parentCard.getBoundingClientRect();
    if (pr.height <= 110 || isInsideFixedContainer(parentCard)) return false;
  }

  // Skip dense week-grid calendar blocks and Studio full-width timeline rows.
  if (isPercentagePositionedCalendarCell(el)) return false;
  if (
    el.closest("ol[aria-label='Déroulé de la journée']") &&
    !el.matches(CARD_SELECTOR)
  ) {
    return false;
  }

  // Never turn wide flat list rows into swollen glass drops.
  if (
    rect.width > 340 &&
    el.tagName !== "SUMMARY" &&
    el.getAttribute("role") !== "combobox"
  ) {
    return false;
  }

  const cs = window.getComputedStyle(el);

  // Dashed-border empty slot buttons (e.g. Studio "Temps libre") look much cleaner
  // as crisp dashed outlines; WebGL2 glass bends dashed edges into dark corner ears.
  if (cs.borderTopStyle === "dashed") return false;

  const radius = parseFloat(cs.borderTopLeftRadius) || 0;
  const hasVisibleChrome =
    radius >= 8 ||
    cls.includes("rounded") ||
    el.tagName === "SUMMARY" ||
    el.getAttribute("role") === "combobox" ||
    el.getAttribute("role") === "tab";
  if (!hasVisibleChrome) return false;

  // Skip bare unstyled inline text links/buttons (transparent bg, no border, not an icon button).
  // Preserves crisp watch-dial typography like Écrin's "Sarah Benali >" link.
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

function shouldAttachGlass(el: HTMLElement): {
  ok: boolean;
  kind?: HostKind;
  inView?: boolean;
} {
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

  // Inline status banners (e.g. `<Notice role="status">` inside Apparence Aperçu) stay crisp CSS;
  // only fixed floating toasts become glass overlays.
  if (el.matches(FLOATING_TOAST_SELECTOR) && !isInsideFixedContainer(el)) {
    return { ok: false };
  }

  const rect = el.getBoundingClientRect();
  if (rect.width < 28 || rect.height < 24) return { ok: false };

  // Keep tinted buttons out of dense timeline rows and week grids as well.
  if (isPercentagePositionedCalendarCell(el)) return { ok: false };
  if (
    el.closest("ol[aria-label='Déroulé de la journée']") &&
    !el.matches(CARD_SELECTOR) &&
    !el.matches(SIGNATURE_PANEL_SELECTOR)
  ) {
    return { ok: false };
  }

  const kind = classifyHost(el, rect);

  if (kind === "button" && !isVisualControlButton(el, rect)) {
    return { ok: false };
  }

  // Never nest tinted buttons inside overlays (e.g. Sheet buttons stay clean inside frosted glass).
  if (kind === "tinted-button" && el.closest(OVERLAY_SELECTOR)) {
    return { ok: false };
  }

  // Avoid nesting card/overlay glass inside another card/dock/hero/overlay glass.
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

  const vh = window.innerHeight || 900;
  const inView = rect.bottom > -240 && rect.top < vh + 240;

  return { ok: true, kind, inView };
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
  // Large signature hero panel (Studio "Maintenant"): glossy tinted liquid glass bevel &
  // cursor light, intentionally still (no swell/pull on a full-width hero banner).
  if (kind === "signature-panel") {
    return {
      material: "tinted",
      tint: 0.85,
      blur: 0,
      swell: false,
      pull: false,
      optics: {
        bendMode: "edge",
        refraction: 1.15,
        dispersion: 0.14,
        light: 1.1,
        rim: 1.2,
        fresnel: 1.3,
        reflection: 1.2,
        caustic: 1.05,
        cursorLight: true,
        shadow: 0.65,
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
        refraction: 1.25,
        dispersion: 0.18,
        light: 1.15,
        rim: 1.25,
        fresnel: 1.3,
        reflection: 1.25,
        caustic: 1.1,
        cursorLight: true,
        shadow: 0.65,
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
        refraction: 1.4,
        magnify: 0.12,
        dispersion: 0.22,
        clearBlur: 0.12,
        clearBlurEdge: 1.2,
        saturation: 1.38,
        light: 1.15,
        rim: 1.3,
        fresnel: 1.38,
        reflection: 1.25,
        caustic: 1.1,
        mirror: 0.9,
        cursorLight: true,
        shadow: 0.5,
      },
    };
  }

  // Compact tactile controls, icon buttons (Bell, `+`, `<`/`>`), tabs, comboboxes:
  // crystal-clear liquid-glass drop matching the Play button on liquidglass.onemorethink.dev.
  if (kind === "button") {
    return {
      material: "clear",
      tint: isDark ? 0.12 : 0.1,
      blur: 0,
      swell: true,
      pull: true,
      optics: {
        bendMode: "edge",
        tintColor: isDark ? "#1a1824" : "#ffffff",
        refraction: 1.35,
        dispersion: 0.22,
        clearBlur: 0.15,
        clearBlurEdge: 1.35,
        saturation: 1.38,
        light: 1.12,
        rim: 1.28,
        fresnel: 1.32,
        reflection: 1.24,
        caustic: 1.08,
        mirror: 0.9,
        cursorLight: true,
        shadow: 0.55,
      },
    };
  }

  // Floating pill bars over scrolling text (e.g. Écrin mobile date strip):
  // crystal edges with light frost separation so scrolled appointments stay clean behind dates.
  if (kind === "floating-bar") {
    return {
      material: "clear",
      tint: isDark ? 0.34 : 0.36,
      blur: 2.2,
      swell: false,
      pull: false,
      optics: {
        bendMode: "edge",
        tintColor: isDark ? "#161420" : "#ffffff",
        refraction: 1.24,
        dispersion: 0.14,
        clearBlur: 0.45,
        clearBlurEdge: 1.5,
        saturation: 1.25,
        light: 1.08,
        rim: 1.26,
        fresnel: 1.3,
        reflection: 1.2,
        caustic: 1.0,
        mirror: 0.75,
        cursorLight: true,
        shadow: 0.65,
      },
    };
  }

  // Floating navigation docks & rails: transparent crystal glass bending everything scrolling under it.
  if (kind === "dock") {
    return {
      material: "clear",
      tint: isDark ? 0.2 : 0.18,
      blur: 0,
      swell: false,
      pull: false,
      optics: {
        bendMode: "edge",
        tintColor: isDark ? "#161420" : "#ffffff",
        refraction: 1.36,
        dispersion: 0.2,
        clearBlur: 0.24,
        clearBlurEdge: 1.5,
        saturation: 1.35,
        light: 1.1,
        rim: 1.28,
        fresnel: 1.32,
        reflection: 1.22,
        caustic: 1.05,
        mirror: 0.85,
        cursorLight: true,
        shadow: 0.72,
      },
    };
  }

  // Full overlays (sheets, menus, dropdowns, popovers, dialogs, toasts):
  // refined crystalline glass with low dispersion so tall edges never RGB-smear.
  if (kind === "overlay") {
    return {
      material: "clear",
      tint: isDark ? 0.48 : 0.46,
      blur: 2.8,
      swell: false,
      pull: false,
      optics: {
        bendMode: "edge",
        tintColor: isDark ? "#161420" : "#ffffff",
        refraction: 1.08,
        dispersion: 0.04,
        clearBlur: 0.55,
        clearBlurEdge: 1.2,
        saturation: 1.2,
        light: 1.02,
        rim: 1.18,
        fresnel: 1.2,
        reflection: 1.12,
        caustic: 0.85,
        mirror: 0.35,
        cursorLight: false,
        shadow: 0.75,
      },
    };
  }

  // Content cards (`.liquid-card`, `.ecrin-object`, `.glass-surface`):
  // crystal-clear transparent glass (`blur: 0`) with restrained chromatic dispersion
  // so clipped cards stay crisp without magenta/rainbow banding.
  return {
    material: "clear",
    tint: isDark ? 0.22 : 0.18,
    blur: 0,
    swell: false,
    pull: false,
    optics: {
      bendMode: "edge",
      tintColor: isDark ? "#181522" : "#ffffff",
      refraction: 1.22,
      dispersion: 0.1,
      clearBlur: 0.2,
      clearBlurEdge: 1.45,
      saturation: 1.28,
      light: 1.05,
      rim: 1.24,
      fresnel: 1.26,
      reflection: 1.18,
      caustic: 0.95,
      mirror: 0.7,
      cursorLight: true,
      shadow: 0.5,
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
 * Each surface receives an isolated non-React DOM portal (`data-glass-portal` + `data-glass-skip`)
 * so React 19 never portals into string-child elements, overlapping glass surfaces never
 * feedback-snapshot each other, and inner scroll containers remain 60 FPS fluid.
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
    let debounceTimer = 0;
    let scrollSyncTimer = 0;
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

      // Prioritize visible docks, floating bars, lenses, overlays, signature hero,
      // visible cards, tinted CTAs, then visible controls.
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
        const basePriority =
          kind === "dock"
            ? 0
            : kind === "floating-bar"
              ? 1
              : kind === "lens"
                ? 2
                : kind === "overlay"
                  ? 3
                  : kind === "signature-panel"
                    ? 4
                    : kind === "card"
                      ? 5
                      : kind === "tinted-button"
                        ? 6
                        : 7;
        // Visible elements always win over off-screen elements when capping active GPU hosts.
        const priority = check.inView ? basePriority : basePriority + 20;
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
          // Prevents other glass layers from snapshotting this glass canvas (eliminates
          // chromatic feedback loops like magenta/pink banding when pills overlap cards).
          portal.setAttribute("data-glass-skip", "");
          portal.setAttribute("aria-hidden", "true");
          if (kind === "signature-panel" || kind === "tinted-button") {
            portal.style.backgroundColor = cs.backgroundColor;
          }
          el.prepend(portal);
          owned.set(el, portal);
        } else if (kind === "signature-panel" || kind === "tinted-button") {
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

    const scheduleImmediate = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(syncHosts);
    };

    const scheduleDebounced = () => {
      clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(scheduleImmediate, 75);
    };

    scheduleImmediate();

    const observer = new MutationObserver((records) => {
      // Ignore mutations caused by our own glass portals/canvases to prevent observer churn.
      const relevant = records.some((r) => {
        const target = r.target instanceof Element ? r.target : null;
        return !target || !target.closest("[data-glass-portal]");
      });
      if (relevant) scheduleDebounced();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "data-sheet", "data-agenda-menu", "role"],
    });

    // When scrolling settles on long lists (e.g. Clients, Appearance), swap off-screen
    // GPU hosts to newly visible cards without doing any DOM work mid-scroll.
    const onScrollSettle = () => {
      clearTimeout(scrollSyncTimer);
      scrollSyncTimer = window.setTimeout(scheduleImmediate, 180);
    };
    window.addEventListener("scroll", onScrollSettle, {
      passive: true,
      capture: true,
    });
    window.addEventListener("resize", scheduleDebounced, { passive: true });

    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      clearTimeout(debounceTimer);
      clearTimeout(scrollSyncTimer);
      observer.disconnect();
      window.removeEventListener("scroll", onScrollSettle, { capture: true });
      window.removeEventListener("resize", scheduleDebounced);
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
