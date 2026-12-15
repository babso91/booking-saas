"use client";

import {
  createContext,
  useContext,
  useSyncExternalStore,
  type CSSProperties,
  type ElementType,
  type ReactNode,
} from "react";

import type { PageKey } from "@/features/sites/presentation";

import type { CatalogService, ShowcaseGroup } from "../catalog/model";
import type { NextSlots } from "../next-slot";
import { isServiceSlot, type PhotoSlot, type SiteConfig } from "./config";
import { grades, motions, typePairs } from "./tokens";
import { atMostTwice } from "./photo-sizes";

// What every scene variant receives: the site's config, its resolved
// tokens, her catalogue as customers see it (business data, given from
// outside: no scene owns or changes it) and the actions of the shared
// functional engine (booking). In the studio, `edit` makes the preview
// itself the editor: touching a photo or a service opens it instead of
// its public behaviour.

export type EngineEdit = {
  photo: (slot: PhotoSlot) => void;
  selected: PhotoSlot | null;
  /** Opens a service in the catalogue editor. */
  service: (id: string) => void;
  selectedService: string | null;
  /**
   * Opens her studio where a section is edited (Higani point 120): each
   * section of the preview says « Modifier » and leads there.
   */
  section?: (kind: PageKey) => void;
};

/** The widths every photo exists in (docs/SITE_PUBLISHING_CONTRACT.md § 8). */
export const PHOTO_WIDTHS = [480, 828, 1200] as const;
export type PhotoWidth = (typeof PHOTO_WIDTHS)[number];

/**
 * Where a photo is served, by asset id and width: the public proxy for her
 * clients, the members' preview in her studio. Never a URL in the config.
 */
export type PhotoSource = (asset: string, width: PhotoWidth) => string;

type Engine = {
  config: SiteConfig;
  photos: PhotoSource;
  /** Her catalogue's public projection: visible, non-empty groups only. */
  catalog: ShowcaseGroup[];
  book: (service: CatalogService | null) => void;
  edit?: EngineEdit;
  /** Her next bookable slot by service (Higani point 2): a hint only. */
  next?: NextSlots;
  /** Her today (business time zone), to say « Demain » rightly. */
  today?: string;
};

const Context = createContext<Engine | null>(null);

export function EngineProvider({
  value,
  children,
}: {
  value: Engine;
  children: ReactNode;
}) {
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useEngine() {
  const engine = useContext(Context);
  if (!engine) throw new Error("useEngine outside EngineProvider");
  const { tokens } = engine.config;
  return {
    ...engine,
    motion: motions[tokens.motion],
    type: typePairs[tokens.type],
    grade: grades[tokens.grade],
  };
}

/** Display type of the site (family, weight, case, tracking). */
export function Display({
  as: Tag = "span",
  className,
  style,
  children,
}: {
  as?: ElementType;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <Tag
      className={className}
      style={{
        fontFamily: "var(--t-display)",
        fontWeight: "var(--t-display-weight)" as unknown as number,
        textTransform:
          "var(--t-display-case)" as CSSProperties["textTransform"],
        letterSpacing: "var(--t-display-tracking)",
        ...style,
      }}
    >
      {children}
    </Tag>
  );
}

/** Small labels: monospace capitals or quiet sentence case, per type pair. */
export function Detail({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const { type } = useEngine();
  return (
    <span
      className={`${type.detailCaps ? "text-[12px] tracking-[0.08em] uppercase" : "text-[14px]"} ${className ?? ""}`}
      style={{ fontFamily: "var(--t-detail)" }}
    >
      {children}
    </span>
  );
}

/**
 * A photo in the site's grade (filter, and an accent wash if any). Without
 * one (none chosen yet, or withdrawn), its place keeps the composition: a
 * surface in the universe's own colours, never a broken image.
 */
export function GradedPhoto({
  id,
  alt,
  sizes = "100vw",
  className,
  eager,
}: {
  /** Its asset id; null or empty: no photo to show. */
  id: string | null;
  alt: string;
  sizes?: string;
  className?: string;
  eager?: boolean;
}) {
  const { grade, config, photos } = useEngine();
  if (!id) return <NoPhoto className={className} />;
  const focal = config.content.focals[id] ?? { x: 50, y: 50 };
  return (
    <span className={`absolute inset-0 block ${className ?? ""}`}>
      {/* Her own photos, already sized (480, 828, 1200) by the server. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={photos(id, 828)}
        // A demo photo, from another site: readable (engine/photo-veil.ts).
        crossOrigin={
          photos(id, 828).startsWith("http") ? "anonymous" : undefined
        }
        srcSet={PHOTO_WIDTHS.map(
          (width) => `${photos(id, width)} ${width}w`,
        ).join(", ")}
        sizes={atMostTwice(sizes)}
        alt={alt}
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager ? "high" : "auto"}
        decoding="async"
        draggable={false}
        className="h-full w-full object-cover"
        style={{
          filter: grade.filter,
          objectPosition: `${focal.x}% ${focal.y}%`,
        }}
      />
      {grade.wash ? (
        <span
          aria-hidden="true"
          className="absolute inset-0 bg-[var(--u-accent)]"
          style={{
            mixBlendMode: grade.wash.blend,
            opacity: grade.wash.opacity,
          }}
        />
      ) : null}
    </span>
  );
}

/** The place of a photo there is none of: the universe's colours, framed. */
function NoPhoto({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-no-photo=""
      className={`absolute inset-0 block ${className ?? ""}`}
      style={{
        background:
          "radial-gradient(120% 90% at 30% 20%, color-mix(in srgb, var(--u-accent) 22%, transparent), transparent 60%), linear-gradient(160deg, color-mix(in srgb, var(--u-ink) 10%, var(--u-bg)), var(--u-bg))",
        boxShadow: "inset 0 0 0 1px var(--u-line)",
      }}
    />
  );
}

/**
 * In the studio: a photo of the preview becomes a touch target that opens
 * it in the photo editor (outlined when it is the one being edited).
 */
export function EditTarget({
  slot,
  inButton,
}: {
  slot: PhotoSlot;
  /** Inside a button already wired to edit: a visual mark only. */
  inButton?: boolean;
}) {
  const { edit } = useEngine();
  if (!edit) return null;
  const selected = edit.selected === slot;
  const className = `absolute inset-0 z-10 -outline-offset-4 ${selected ? "outline-4 outline-white" : "outline-2 outline-white/70 outline-dashed"}`;
  const badge = (
    <span
      // On the cover, below the site's header (its name sits at the top).
      className={`absolute ${slot === "cover" ? "top-[4.75rem]" : "top-3"} left-3 rounded-full bg-black/70 px-3 py-1.5 text-[12.5px] font-medium text-white backdrop-blur`}
      style={{ fontFamily: "var(--font-site-sans)" }}
    >
      ✎ Photo
    </span>
  );
  if (inButton) {
    return (
      <span aria-hidden="true" className={className}>
        {badge}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={() => edit.photo(slot)}
      aria-label={
        slot === "cover"
          ? "Modifier la photo de couverture"
          : slot === "portrait"
            ? "Modifier la photo de ton portrait"
            : slot === "logo"
              ? "Modifier le logo"
              : isServiceSlot(slot)
                ? "Modifier la photo de la prestation"
                : `Modifier la photo de la réalisation ${slot + 1}`
      }
      className={`${className} cursor-pointer`}
    >
      {badge}
    </button>
  );
}

/**
 * How an element appears when it scrolls into view, in the site's motion
 * language (a clean wipe, a slow rise out of blur, a springy pop): marks
 * for the site's reveal (engine/reveal.module.css, armed in site.tsx).
 * They hide nothing by themselves: rendered on the server, without
 * JavaScript or before hydration, the element is simply visible.
 */
export function useReveal() {
  const { motion } = useEngine();
  return (index = 0) => ({
    "data-reveal": motion.entrance,
    "data-reveal-index": String(Math.min(Math.max(index, 0), 8)),
  });
}

/** The CSS variables of the reveal, from the motion language. */
export function revealVariables(motion: {
  entrance: string;
  duration: number;
  ease: readonly number[];
}): CSSProperties {
  return {
    "--reveal-d": `${motion.duration}s`,
    "--reveal-ease": `cubic-bezier(${motion.ease.join(",")})`,
    "--reveal-step": motion.entrance === "bloom" ? "0.2s" : "0.08s",
  } as CSSProperties;
}

const LESS_MOTION = "(prefers-reduced-motion: reduce)";

/**
 * Whether she asked for less motion, safe for hydration: answers as the
 * server did (it cannot know: no) while the page hydrates, then her real
 * preference, and follows it if it changes. motion's useReducedMotion
 * answers her preference at once on the client, so a scroll effect
 * rendered still on the client and moving on the server made the
 * hydrated attributes differ (a style React never patches).
 */
export function useLessMotion() {
  return useSyncExternalStore(
    (changed) => {
      const query = window.matchMedia(LESS_MOTION);
      query.addEventListener("change", changed);
      return () => query.removeEventListener("change", changed);
    },
    () => window.matchMedia(LESS_MOTION).matches,
    () => false,
  );
}

/**
 * "25 €", "12,50 €" (never "12,5 €"); a field typed wrong says so. In her
 * catalogue's currency (euros unless it says otherwise).
 */
export const euros = (cents: number, currency = "EUR") => {
  if (!Number.isFinite(cents)) return "prix à corriger";
  const fraction = cents % 100 ? 2 : 0;
  if (currency === "EUR")
    return `${(cents / 100).toLocaleString("fr-FR", {
      minimumFractionDigits: fraction,
      maximumFractionDigits: 2,
    })} €`;
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    minimumFractionDigits: fraction,
    maximumFractionDigits: 2,
  }).format(cents / 100);
};

/** A price as customers read it: "Offert" rather than "0 €". */
export const price = (cents: number, currency = "EUR") =>
  cents === 0 ? "Offert" : euros(cents, currency);

/**
 * Small text that informs rather than labels (a duration, a price note):
 * the body face in sentence case, so it reads like a sentence, where
 * `Detail` keeps the universe's index-like capitals.
 */
export function Note({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <span className={`text-[14px] leading-snug ${className ?? ""}`}>
      {children}
    </span>
  );
}

export const minutes = (value: number) => {
  const hours = Math.floor(value / 60);
  const rest = value % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${String(rest).padStart(2, "0")}` : `${hours} h`;
};
