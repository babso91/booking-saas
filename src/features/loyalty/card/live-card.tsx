"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { useReducedMotion } from "@/lib/hooks/use-reduced-motion";
import { cn } from "@/lib/cn";

import styles from "./card.module.css";
import { createLiveCard, type LiveCard as Card } from "./live";
import {
  describeCard,
  loadFaces,
  printCard,
  room,
  type Holder,
  type PrintedLook,
} from "./print";
import type { Room } from "./scene";

/** Her logo, read before it is printed; `ready` once it is, or cannot be. */
export function useLogo(url: string | null) {
  const [read, setRead] = useState<{ url: string; image?: HTMLImageElement }>();
  useEffect(() => {
    if (!url) return;
    let gone = false;
    const image = new Image();
    image.src = url;
    // A logo that cannot be read: the card carries the name instead.
    image.decode().then(
      () => !gone && setRead({ url, image }),
      () => !gone && setRead({ url }),
    );
    return () => {
      gone = true;
    };
  }, [url]);
  const ready = !url || read?.url === url;
  return { ready, logo: url && ready ? read?.image : undefined };
}

const whole = (box: HTMLElement): Room => ({
  x: 0,
  y: 0,
  width: box.clientWidth,
  height: box.clientHeight,
});

/**
 * One loyalty card, alive: it turns under the finger and over at a tap. The
 * page still scrolls from it. Where the device cannot draw it, its flat print.
 */
export function LiveCard({
  look,
  holder,
  className,
  free = whole,
  full = false,
  how,
  onCard,
  children,
}: {
  look: PrintedLook;
  holder: Holder;
  className?: string;
  /** The part left to the card. */
  free?: (box: HTMLElement) => Room;
  /** Takes every gesture (a screen of its own, that does not scroll). */
  full?: boolean;
  /** How it takes on a new look. */
  how?: "spin" | "swing" | undefined;
  onCard?: (card: Card | null) => void;
  children?: ReactNode;
}) {
  const still = useReducedMotion();
  const host = useRef<HTMLDivElement>(null);
  const card = useRef<Card>(null);
  const latest = useRef({ free, onCard });
  const [turned, setTurned] = useState(false);
  const [flat, setFlat] = useState(false);
  const [canAsk, setCanAsk] = useState(false);
  // The device took the drawing back (a phone does, in the background).
  const [run, setRun] = useState(0);
  useEffect(() => {
    latest.current = { free, onCard };
  });

  useEffect(() => {
    const box = host.current!;
    // Made here: a canvas whose drawing was given back can never draw again.
    const canvas = document.createElement("canvas");
    box.prepend(canvas);
    const live = createLiveCard(canvas, {
      still,
      onTurn: setTurned,
      room: () => latest.current.free(box),
    });
    card.current = live;
    latest.current.onCard?.(live);
    const lost = () => setRun((value) => value + 1);
    canvas.addEventListener("webglcontextlost", lost);

    setFlat(!live);
    setCanAsk(!!live?.canAskTilt);
    return () => {
      canvas.removeEventListener("webglcontextlost", lost);
      card.current = null;
      latest.current.onCard?.(null);
      live?.end();
      canvas.remove();
    };
  }, [run, still]);

  const { salon, letter, logo } = look;
  const key = JSON.stringify([{ ...look, logo: undefined }, holder]);
  const wanted = useRef({ look, holder, how });
  useEffect(() => {
    wanted.current = { look, holder, how };
  });
  useEffect(() => {
    const { look, holder, how } = wanted.current;
    if (card.current) return void card.current.print(look, holder, how);
    if (!flat) return;
    let gone = false;
    void loadFaces(look, salon + letter).then(() => {
      if (gone) return;
      const [front] = printCard(look, holder, { side: "front", flat: true });
      front!.className = styles.flat!;
      host.current?.querySelector(`.${styles.flat}`)?.remove();
      host.current?.prepend(front!);
    });
    return () => {
      gone = true;
    };
  }, [key, salon, letter, logo, flat, run, still]);

  const around = room(look);
  const keys = (event: KeyboardEvent) => {
    const way = { Enter: 1, " ": 1, ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!way || event.target !== event.currentTarget) return;
    event.preventDefault();
    card.current?.flip(way);
  };
  return (
    <div
      className={cn(styles.room, className)}
      style={
        {
          "--field": around.field,
          "--pool": around.pool,
          "--on-field": around.ink,
        } as CSSProperties
      }
    >
      <div
        ref={host}
        className={cn(styles.host, full && styles.full)}
        {...(flat
          ? { role: "img", "aria-label": describeCard(look, holder, false) }
          : {
              role: "button",
              tabIndex: 0,
              "aria-label": describeCard(look, holder, turned),
              onKeyDown: keys,
            })}
      />
      {canAsk ? (
        <button
          type="button"
          className={styles.tilt}
          onClick={() => {
            setCanAsk(false);
            void card.current?.askTilt();
          }}
        >
          Bouger avec le téléphone
        </button>
      ) : null}
      {children}
    </div>
  );
}
