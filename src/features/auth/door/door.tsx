"use client";

import Link from "next/link";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";

import { brand } from "@/lib/brand";

import styles from "./door.module.css";
import { openDark } from "./passage";
import type { DoorScene } from "./scene";

type Door = Pick<
  DoorScene,
  "typed" | "missing" | "wait" | "refuse" | "away" | "calm" | "open"
>;

const DoorContext = createContext<Door | null>(null);

/** The door around a form; null when it is shown without one. */
export const useDoor = () => useContext(DoorContext);

/** The landing page's night, and the form in front of it. */
export function DoorStage({ children }: { children: ReactNode }) {
  const night = useRef<HTMLDivElement>(null);
  const flower = useRef<HTMLImageElement>(null);
  const scene = useRef<DoorScene | null>(null);

  useEffect(() => {
    const box = night.current!;
    // Its own canvas each time: a graphics context given back is not reused.
    const canvas = document.createElement("canvas");
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const off = new AbortController();
    const { signal } = off;
    // The form is there first; the sky comes when it can.
    void Promise.all([
      import("./scene"),
      flower.current!.decode(),
      document.fonts.load("800 expanded 100px Archivo", "Higani"),
    ])
      .then(([{ createScene }]) => {
        if (signal.aborted) return;
        box.append(canvas);
        const made = createScene(canvas, flower.current!, calm.matches);
        if (!made) return canvas.remove();
        scene.current = made;
        box.dataset.ready = "";
        const watch = new ResizeObserver(made.resize);
        watch.observe(canvas);
        signal.addEventListener("abort", () => watch.disconnect());
        document.addEventListener(
          "visibilitychange",
          () => (document.hidden ? made.pause() : made.play()),
          { signal },
        );
        const hand = (event: PointerEvent) =>
          made.point(event.clientX, event.clientY, event.buttons > 0);
        const gone = (event: PointerEvent) => {
          if (event.pointerType !== "mouse") made.point(-999, -999, false);
        };
        const passive = { signal, passive: true };
        window.addEventListener("pointermove", hand, passive);
        window.addEventListener("pointerdown", hand, passive);
        window.addEventListener("pointerup", gone, passive);
        window.addEventListener("pointercancel", gone, passive);
      })
      .catch((error) => console.error("The sky stays still", error));
    return () => {
      off.abort();
      scene.current?.free();
      scene.current = null;
      canvas.remove();
      delete box.dataset.ready;
      // The next page is there: the dark, if it closed, may open.
      openDark();
    };
  }, []);

  const door = useMemo<Door>(
    () => ({
      typed: (email, password) => scene.current?.typed(email, password),
      missing: () => scene.current?.missing(),
      wait: () => scene.current?.wait(),
      refuse: (word, strength) => scene.current?.refuse(word, strength),
      away: () => {
        night.current!.dataset.leaving = "";
        scene.current?.away();
      },
      calm: () => {
        delete night.current!.dataset.leaving;
        scene.current?.calm();
      },
      open: (next) => {
        if (!scene.current) return next();
        night.current!.dataset.leaving = "";
        scene.current.open(next);
      },
    }),
    [],
  );

  return (
    <DoorContext value={door}>
      <div className={styles.stage}>
        <div ref={night} className={styles.night} aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element -- Read by the sky, and shown until it is there. */}
          <img ref={flower} src="/brand/fleur.webp" alt="" />
        </div>
        <header className={styles.top}>
          <Link href="/" aria-label={`${brand.name} — accueil`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- The same small file. */}
            <img src="/brand/fleur.webp" alt="" width="30" height="27" />
            {brand.name}
          </Link>
        </header>
        <main className={styles.room}>{children}</main>
      </div>
    </DoorContext>
  );
}
