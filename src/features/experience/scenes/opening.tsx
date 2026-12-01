"use client";

import { bookingLabel, sectionTitle } from "@/features/sites/presentation";

import { motion, useScroll, useTransform } from "motion/react";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";

import {
  Detail,
  Display,
  EditTarget,
  GradedPhoto,
  useEngine,
  useLessMotion,
} from "../engine/engine";
import type { OpeningVariant, SiteConfig } from "../engine/config";
import { usePhotoVeil } from "../engine/photo-veil";
import { typePairs, veilStrength } from "../engine/tokens";
import { Veil } from "../engine/veil";
import { displayWidthEm } from "./fit";
import styles from "./opening.module.css";

// Opening scenes: the first frame of a professional's site. Each is its
// own composition; the cover's entrance follows the motion language.
//
// Entrances are CSS animations (opening.module.css): the first frame is the
// one most phones wait for, and a CSS animation starts with the first paint
// instead of after hydration. Scroll effects stay with motion, and stop
// under "reduce motion" (useLessMotion).

type Entrance = { className: string; style: CSSProperties };

/** A CSS entrance of opening.module.css, timed like the language. */
function enter(
  kind: "cut" | "reveal" | "zoom" | "fade" | "snap" | "rise" | "slide" | "seal",
  timing: { duration: number; delay?: number; ease: readonly number[] },
  vars: Record<string, string> = {},
): Entrance {
  return {
    className: `${styles.enter} ${styles[kind]}`,
    style: {
      "--d": `${timing.duration}s`,
      "--delay": `${timing.delay ?? 0}s`,
      "--ease": `cubic-bezier(${timing.ease.join(",")})`,
      ...vars,
    } as CSSProperties,
  };
}

/** A scroll-driven value, or a still one when she asked for less motion. */
function useParallax<T, S>(value: T, still: S): T | S {
  return useLessMotion() ? still : value;
}

export function Opening({ variant }: { variant: OpeningVariant }) {
  if (variant === "bloom") return <BloomOpening />;
  if (variant === "kinetic") return <KineticOpening />;
  return <DidoneCutOpening />;
}

/** The cover's first appearance, in the site's motion language. */
function useCoverEntrance(): { frame: Entrance; image: Entrance } {
  const { motion: language } = useEngine();
  const { ease, entrance } = language;
  if (entrance === "cut") {
    return {
      frame: enter("cut", { duration: 1, ease }),
      image: enter("zoom", { duration: 1.4, ease }, { "--from-scale": "1.25" }),
    };
  }
  if (entrance === "snap") {
    return {
      frame: enter("snap", { duration: 0.7, ease }),
      image: enter("zoom", { duration: 0.9, ease }, { "--from-scale": "1.1" }),
    };
  }
  return {
    frame: enter("fade", { duration: 2.2, ease }),
    image: enter("zoom", { duration: 6, ease }, { "--from-scale": "1.12" }),
  };
}

/** Lookbook cover: the photo cut in, an enormous name over it. */
function longestWord(text: string): string {
  return text
    .split(/\s+/)
    .reduce(
      (longest, word) => (word.length > longest.length ? word : longest),
      "",
    );
}

function DidoneCutOpening() {
  const { config, grade, motion: language } = useEngine();
  const entrance = useCoverEntrance();
  const section = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({
    target: section,
    offset: ["start start", "end start"],
  });
  const scale = useParallax(
    useTransform(scrollYProgress, [0, 1], [1, 0.82]),
    1,
  );
  const wait = language.entrance === "bloom" ? 1.2 : 0.7;
  const title = useRef<HTMLDivElement>(null);
  const titleHeight = useHeight(title);
  const titleY = useParallax(
    useTransform(scrollYProgress, [0, 1], [0, -0.6 * (titleHeight ?? 0)]),
    0,
  );
  const frame = useRef<HTMLDivElement>(null);
  const strength = usePhotoVeil({
    root: frame,
    box: frame,
    photo: photoKey(config),
    text: "#FFFFFF",
    veil: "#000000",
    full: config.content.cover ? FULL_BLACK : 0,
    filter: grade.filter,
    under: shaded,
    rise: 0.3,
  });
  const name = sectionTitle(config.presentation, "opening", config.brand.name);
  const uppercase = typePairs[config.tokens.type].displayCase === "uppercase";
  const fitOf = (text: string) =>
    `calc((100vw - 2rem) / ${displayWidthEm(text, uppercase).toFixed(2)})`;
  const kindLine = enter("reveal", {
    duration: 0.9,
    delay: wait,
    ease: language.ease,
  });
  const nameLine = enter("slide", {
    duration: 0.9,
    delay: wait + 0.1,
    ease: language.ease,
  });

  return (
    <section ref={section} className="relative h-[115svh] bg-[var(--u-bg)]">
      <motion.div
        ref={frame}
        className="sticky top-0 h-svh overflow-hidden"
        style={{ scale }}
      >
        <div
          className={`absolute inset-0 overflow-hidden ${entrance.frame.className}`}
          style={entrance.frame.style}
        >
          <div
            className={`absolute inset-0 ${entrance.image.className}`}
            style={entrance.image.style}
          >
            <GradedPhoto id={config.content.cover} alt="" eager />
          </div>
          <EditTarget slot="cover" />
        </div>
        <div className="grain pointer-events-none absolute inset-0" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-[linear-gradient(0deg,rgba(0,0,0,.85),transparent)]" />
        {/* Beside the name, not in it: inside, its inversion would be of the
            veil instead of the photo. Moves with it. */}
        <motion.div
          aria-hidden="true"
          style={{ y: titleY, height: titleHeight ?? "45svh" }}
          className="pointer-events-none absolute inset-x-0 bottom-0 isolate"
        >
          <Veil color="#000" strength={strength} />
        </motion.div>
        {/* Not moved itself: a moved box would keep the name's inversion
            from seeing the photo. */}
        <div
          ref={title}
          className="absolute inset-x-0 bottom-0 px-4 pb-[calc(max(env(safe-area-inset-bottom),14px)+76px)] text-white"
        >
          <motion.div style={{ y: titleY }}>
            <p
              data-on-photo="4.5"
              className={`flex justify-between ${kindLine.className}`}
              style={kindLine.style}
            >
              <Detail>Nº 01 — {config.brand.kind}</Detail>
              <Detail>{config.brand.location}</Detail>
            </p>
          </motion.div>
          <motion.h1
            style={{ y: titleY }}
            {...(name ? { "data-on-photo": "3", "data-invert": "" } : {})}
            className={
              name ? "mt-3 overflow-hidden mix-blend-difference" : "sr-only"
            }
          >
            {!name && config.brand.name}
            <span
              className={`block ${nameLine.className}`}
              style={nameLine.style}
            >
              {/* Enormous, but whole: her full name, one word per line if
                  need be, its longest word never cut mid-letter; a long
                  name gets smaller rather than taking over the cover. */}
              <Display
                className="block text-[length:min(34vw,var(--fit))] leading-[0.8] text-balance md:text-[length:min(24vw,var(--fit))]"
                style={
                  {
                    "--fit": `min(${fitOf(longestWord(name))}, ${fitOf(name)} * 2.6)`,
                  } as CSSProperties
                }
              >
                {name}
              </Display>
            </span>
          </motion.h1>
        </div>
      </motion.div>
    </section>
  );
}

/** Enough black for any photo: a large inverted name, a small white line. */
const FULL_BLACK = 0.7;
/** The cover's own shade, under everything (the gradient below). */
const SHADE = 0.55;
const shaded = (y: number) => ({
  color: "#000000",
  amount: Math.max(0, 0.85 * (1 - (1 - y) / SHADE)),
});

const photoKey = ({ content }: SiteConfig) =>
  `${content.cover}:${JSON.stringify(content.focals[content.cover ?? ""] ?? null)}`;

/** Its height as laid out, or null before that. */
function useHeight(ref: RefObject<HTMLElement | null>) {
  const [height, setHeight] = useState<number | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) =>
      setHeight(entry!.borderBoxSize[0]!.blockSize),
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);
  return height;
}

/** Sensory cover: light blooms, the name surfaces word by word. */
function BloomOpening() {
  const { config, grade, motion: language } = useEngine();
  const { palette } = config.tokens;
  const frame = useRef<HTMLDivElement>(null);
  const strength = usePhotoVeil({
    root: frame,
    box: frame,
    photo: photoKey(config),
    text: palette.ink,
    veil: palette.bg,
    full: config.content.cover ? veilStrength(palette.ink, palette.bg) : 0,
    filter: grade.filter,
    under: () => ({ color: palette.bg, amount: 0.15 }),
  });
  const entrance = useCoverEntrance();
  const section = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({
    target: section,
    offset: ["start start", "end start"],
  });
  const veil = useParallax(
    useTransform(scrollYProgress, [0, 0.8], [0.15, 0.75]),
    0.15,
  );
  const titleY = useParallax(
    useTransform(scrollYProgress, [0, 1], [0, 120]),
    0,
  );
  // The photo blooms first, then her name surfaces: soon enough that her
  // name is read within the first seconds, even on a slow phone.
  const wait = language.entrance === "bloom" ? 0.6 : 0.45;
  const name = sectionTitle(config.presentation, "opening", config.brand.name);
  const words = name.split(" ");
  // Newsreader sets narrower than the widest face displayWidthEm covers
  // (measured: 0.74 to 0.9 of it).
  const widest =
    displayWidthEm(
      longestWord(name),
      typePairs[config.tokens.type].displayCase === "uppercase",
    ) * (config.tokens.type === "soft-serif" ? 0.9 : 1);
  const kindLine = enter(
    "rise",
    { duration: 1.4, delay: wait + 0.8, ease: language.ease },
    { "--rise": "0px" },
  );

  return (
    <section
      ref={section}
      className="relative h-[120svh] bg-[var(--u-bg)] text-[var(--u-ink)]"
    >
      <div ref={frame} className="sticky top-0 h-svh overflow-hidden">
        <div
          className={`absolute inset-0 overflow-hidden ${entrance.frame.className}`}
          style={entrance.frame.style}
        >
          <div
            className={`absolute inset-0 ${entrance.image.className}`}
            style={entrance.image.style}
          >
            <GradedPhoto id={config.content.cover} alt="" eager />
          </div>
          <EditTarget slot="cover" />
        </div>
        <motion.div
          className="absolute inset-0 bg-[var(--u-bg)]"
          style={{ opacity: veil }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(120% 70% at 50% 110%, color-mix(in srgb, var(--u-bg) 95%, transparent) 20%, transparent 70%)",
          }}
        />
        <motion.div
          style={{ y: titleY }}
          className="absolute inset-x-0 bottom-[14svh] isolate px-6 text-center"
        >
          <Veil color="var(--u-bg)" strength={strength} />
          <h1
            data-on-photo="3"
            // Whole: its longest word never cut; on a phone held sideways,
            // small enough to stay under the header.
            className={
              words[0]
                ? "text-[length:min(clamp(52px,16vw,120px),18svh,var(--fit))] leading-[0.95]"
                : "sr-only"
            }
            style={
              {
                "--fit": `calc((100vw - 3rem) / ${widest.toFixed(2)})`,
              } as CSSProperties
            }
          >
            {!words[0] && config.brand.name}
            {words.map((word, index) => {
              const rise = enter(
                "rise",
                {
                  duration: language.duration * 1.1,
                  delay: wait + index * 0.25,
                  ease: language.ease,
                },
                { "--rise": "24px", "--blur": "8px" },
              );
              return (
                <span
                  key={`${word}-${index}`}
                  className={`inline-block ${rise.className}`}
                  style={rise.style}
                >
                  <Display>{word}</Display>
                  {index < words.length - 1 ? " " : ""}
                </span>
              );
            })}
          </h1>
          <p
            data-on-photo="4.5"
            className={`mt-4 ${kindLine.className}`}
            style={kindLine.style}
          >
            <Detail>
              {config.brand.kind} · {config.brand.location}
            </Detail>
          </p>
          <motion.span
            aria-hidden="true"
            className="mx-auto mt-10 block h-12 w-px origin-top bg-[var(--u-ink)]/50"
            initial={{ scaleY: 0 }}
            animate={{ scaleY: [0, 1, 0] }}
            transition={{
              duration: 3,
              delay: wait + 1.4,
              repeat: Infinity,
              ease: "easeInOut",
            }}
          />
        </motion.div>
      </div>
    </section>
  );
}

/**
 * Expressive cover: the name runs in bands across the accent field, the
 * photo is a tilted card, and a spinning seal books in one tap.
 */
function KineticOpening() {
  const { config, motion: language, book } = useEngine();
  const entrance = useCoverEntrance();
  const name = sectionTitle(config.presentation, "opening", config.brand.name);
  const band = name ? `${name} ✶ ${config.brand.kind} ✶ `.repeat(4) : "";
  const line = enter(
    "rise",
    { duration: language.duration, delay: 0.5, ease: language.ease },
    { "--rise": "12px" },
  );
  const seal = enter("seal", {
    duration: 0.7,
    delay: 0.8,
    ease: language.ease,
  });

  return (
    <section className="relative flex min-h-svh flex-col justify-center overflow-hidden bg-[var(--u-accent)] pt-20 pb-28 text-[var(--u-on-accent)]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex flex-col justify-center gap-2 opacity-95"
      >
        {[0, 1, 2].map((row) => (
          <motion.div
            key={row}
            className="whitespace-nowrap"
            initial={{ x: row % 2 ? "-50%" : "0%" }}
            animate={{ x: row % 2 ? "0%" : "-50%" }}
            transition={{
              duration: 26 + row * 6,
              repeat: Infinity,
              ease: "linear",
            }}
          >
            <Display className="text-[22vw] leading-[0.86] md:text-[14vw]">
              {band}
            </Display>
          </motion.div>
        ))}
      </div>
      <div className="relative mx-auto w-[64vw] max-w-[360px]">
        <motion.div
          className={`relative aspect-[3/4] w-full overflow-hidden shadow-[0_40px_80px_-30px_rgba(0,0,0,.6)] ${entrance.frame.className}`}
          style={{
            ...entrance.frame.style,
            // The tilt, also held by the entrance while it plays.
            ["--tilt" as string]: "-4deg",
            borderRadius: "var(--s-radius)",
            rotate: -4,
          }}
          whileHover={{ rotate: 0, scale: 1.02 }}
        >
          <div
            className={`absolute inset-0 ${entrance.image.className}`}
            style={entrance.image.style}
          >
            <GradedPhoto id={config.content.cover} alt="" eager sizes="64vw" />
          </div>
          <EditTarget slot="cover" />
        </motion.div>
        {/* The seal, stuck on the photo's corner (never over her location
            line): a round button (its name says what it does) under a
            rotating ring of text, which is decoration only (outside the
            button, so its repeated words are not read as its label). */}
        <motion.div
          className={`absolute -right-10 -bottom-12 size-28 md:-right-16 md:-bottom-14 md:size-36 ${seal.className}`}
          style={seal.style}
          whileTap={{ scale: 0.92 }}
          // Its button is what the keyboard reaches, not its frame.
          tabIndex={-1}
        >
          <button
            type="button"
            onClick={() => book(null)}
            aria-label={`${bookingLabel(config.presentation)} chez ${config.brand.name}`}
            className="absolute inset-0 cursor-pointer rounded-full bg-[var(--u-bg)] text-[var(--u-ink)]"
          >
            <span className="text-[26px]" aria-hidden="true">
              →
            </span>
          </button>
          <motion.svg
            viewBox="0 0 100 100"
            className="pointer-events-none absolute inset-0 text-[var(--u-ink)]"
            animate={{ rotate: 360 }}
            transition={{ duration: 14, repeat: Infinity, ease: "linear" }}
            aria-hidden="true"
          >
            <defs>
              <path
                id="seal"
                d="M50 50 m-36 0 a36 36 0 1 1 72 0 a36 36 0 1 1 -72 0"
              />
            </defs>
            <text
              fontSize="10.5"

              fill="currentColor"
              style={{ fontFamily: "var(--t-detail)" }}
            >
              <textPath href="#seal" textLength="224" lengthAdjust="spacing">
                {(
                  bookingLabel(config.presentation).toLocaleUpperCase("fr-FR") +
                  " ✶ "
                ).repeat(2)}
              </textPath>
            </text>
          </motion.svg>
        </motion.div>
      </div>
      <p
        className={`relative mt-16 px-6 text-center md:mt-20 ${line.className}`}
        style={line.style}
      >
        <Detail>
          {config.brand.location} — réservation en ligne, sans compte
        </Detail>
      </p>
    </section>
  );
}
