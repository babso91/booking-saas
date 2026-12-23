"use client";

import { useEffect, useMemo, useRef, type RefObject } from "react";

import { luminance } from "@/features/sites/contrast";
import {
  livingLettering,
  livingOptions,
  livingTones,
  type Living,
  type LivingWorldId,
} from "@/features/sites/living";

import { useEngine } from "../engine/engine";
import type { LivingEngine, World } from "./engine";
import styles from "./living.module.css";

// The matter of a living universe: a canvas behind her real page, drawn by
// one engine whatever the universe. Loaded after the page, never in front of
// it: until then, and wherever WebGL is missing, her name and her photos are
// simply there (living.module.css, `data-matter`).

const worlds: Record<LivingWorldId, () => Promise<{ default: World }>> = {
  nuee: () => import("./worlds/nuee"),
  horizon: () => import("./worlds/horizon"),
  matiere: () => import("./worlds/matiere"),
  trace: () => import("./worlds/trace"),
  floraison: () => import("./worlds/floraison"),
  sensoriel: () => import("./worlds/sensoriel"),
  editorial: () => import("./worlds/editorial"),
  expressif: () => import("./worlds/expressif"),
};

export function LivingMatter({
  living,
  page,
  matter,
  onMatter,
  covered,
}: {
  living: Living;
  /** Her site's root: what the engine reads its places from. */
  page: RefObject<HTMLElement | null>;
  /** Its engine, once it runs: her booking talks to it too. */
  matter: LivingEngine | null;
  onMatter: (engine: LivingEngine | null) => void;
  /** Her booking is open over it, as a page. */
  covered: boolean;
}) {
  const { config, photos } = useEngine();
  const host = useRef<HTMLDivElement>(null);
  const { name } = config.brand;
  const logo = config.content.logo ? photos(config.content.logo, 828) : null;
  // As text: the same dress never starts the matter again.
  const dress = useMemo(
    () => JSON.stringify({ living, name, logo }),
    [living, name, logo],
  );
  const first = useRef(true);

  useEffect(() => {
    const root = page.current;
    if (!root || !host.current) return;
    // One canvas a life: a freed WebGL context never comes back.
    const canvas = document.createElement("canvas");
    host.current.append(canvas);
    let stopped = false;
    let engine: LivingEngine | null = null;
    void import("./engine").then(
      ({ createEngine }) => {
        if (stopped) return;
        engine = createEngine(canvas, root);
        onMatter(engine);
      },
      // Out of reach: her page stands without it.
      (error) => console.error(error),
    );
    return () => {
      stopped = true;
      engine?.destroy();
      onMatter(null);
      canvas.remove();
    };
  }, [page, onMatter]);

  useEffect(() => matter?.cover(covered), [matter, covered]);

  useEffect(() => {
    const root = page.current;
    if (!root || !matter) return;
    let stale = false;
    const wear = async () => {
      const worn = JSON.parse(dress) as {
        living: Living;
        name: string;
        logo: string | null;
      };
      const { font, ...lettering } = livingLettering(worn.living);
      const family = getComputedStyle(root).getPropertyValue(font).trim();
      const [world, image] = await Promise.all([
        worlds[worn.living.world](),
        worn.logo && !worn.living.sign ? picture(worn.logo) : null,
        // Drawn with her letters, not with the ones that wait for them.
        document.fonts
          .load(`${lettering.weight} 40px ${family}`, worn.name)
          .catch(() => null),
      ]);
      if (stale) return;
      const tones = livingTones(worn.living);
      matter.use(world.default, {
        name: worn.name,
        sign: { text: worn.living.sign, image: image ?? undefined },
        pick: livingOptions(worn.living),
        colour: { ...tones, dark: luminance(tones.field) < 0.18 },
        face: { ...lettering, family },
      });
    };
    // While she types her name or slides a colour: once she pauses.
    const pause = setTimeout(
      () => void wear().catch((error) => console.error(error)),
      first.current ? 0 : 280,
    );
    first.current = false;
    return () => {
      stale = true;
      clearTimeout(pause);
    };
  }, [dress, page, matter]);

  return <div ref={host} aria-hidden="true" className={styles.matter} />;
}

async function picture(src: string) {
  const image = new Image();
  if (src.startsWith("http")) image.crossOrigin = "anonymous";
  image.src = src;
  try {
    await image.decode();
    return image;
  } catch {
    // Withdrawn or out of reach: her initial instead.
    return null;
  }
}
