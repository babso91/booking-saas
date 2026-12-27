"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";

import styles from "./door.module.css";
import { coverFrom, liftShutter } from "./opening";
import { hang, type Hanging } from "./physics";

type Door = {
  /** What the sign says; the form says everything that matters. */
  say(words: string): void;
  knock(): void;
  refuse(): void;
  settle(): void;
  open(enter: () => void): void;
};

const DoorContext = createContext<Door | null>(null);

/** The door around a form; null when it is shown without one. */
export const useDoor = () => useContext(DoorContext);

const GREETING = "Toc toc ?";
const still = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The form, and the wall where Higani's sign hangs. */
export function DoorStage({ children }: { children: ReactNode }) {
  const wall = useRef<HTMLDivElement>(null);
  const plate = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const ropes = useRef<(SVGPathElement | null)[]>([]);
  const body = useRef<Hanging | null>(null);
  const turn = useRef({ at: 0, speed: 0, to: 0 });
  const frame = useRef(0);
  const last = useRef(0);
  const [words, setWords] = useState(GREETING);

  const draw = useCallback(() => {
    const sign = body.current;
    const face = plate.current;
    if (!sign || !face || !shade.current) return;
    const { x, y, angle } = sign.pose();
    const yaw = turn.current.at;
    const place = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    face.style.transform = `${place} rotate(${angle}rad) rotateY(${yaw}rad)`;
    // Safari shows both sides of a turned plate: the one facing us is chosen here.
    face.dataset.side = Math.cos(yaw) < 0 ? "back" : "front";
    face.style.setProperty("--sheen", `${50 + angle * 90 + yaw * 30}%`);
    shade.current.style.transform = `translate(22px, 30px) ${place} rotate(${angle}rad) scaleX(${Math.max(0.06, Math.abs(Math.cos(yaw)))})`;
    // The cords follow the edge of the plate as it turns.
    const narrow = Math.abs(Math.cos(yaw));
    sign.cords.forEach((rope, side) => {
      const tied = side === 0 || !sign.loose;
      const d = rope
        .map((p, i) => {
          const pull = tied ? (i / (rope.length - 1)) * (1 - narrow) : 0;
          return `${i ? "L" : "M"}${p.x + (x - p.x) * pull} ${p.y}`;
        })
        .join("");
      ropes.current[side]?.setAttribute("d", d);
      ropes.current[side + 2]?.setAttribute("d", d);
    });
  }, []);

  const wake = useCallback(() => {
    if (frame.current || !body.current) return;
    last.current = performance.now();
    const tick = (now: number) => {
      const seconds = Math.min(0.05, (now - last.current) / 1000);
      last.current = now;
      const t = turn.current;
      // Turning on its cords: a spring, a little under-damped.
      for (let i = 0; i < 4; i += 1) {
        t.speed += ((t.to - t.at) * 130 - t.speed * 15) * (seconds / 4);
        t.at += t.speed * (seconds / 4);
      }
      const turning =
        Math.abs(t.to - t.at) > 0.002 || Math.abs(t.speed) > 0.002;
      const moving = body.current?.advance(seconds);
      draw();
      frame.current = moving || turning ? requestAnimationFrame(tick) : 0;
    };
    frame.current = requestAnimationFrame(tick);
  }, [draw]);

  useEffect(() => {
    const room = wall.current!;
    let width = 0;
    const lay = () => {
      if (!plate.current || room.clientWidth === width) return;
      const first = width === 0;
      width = room.clientWidth;
      const { offsetWidth, offsetHeight } = plate.current;
      const drop = parseFloat(
        getComputedStyle(room).getPropertyValue("--drop"),
      );
      const loose = body.current?.loose;
      body.current = hang({
        nail: { x: width / 2, y: 0 },
        // From eyelet to eyelet: that is where the cords pull.
        width: offsetWidth * 0.84,
        height: offsetHeight * 0.86,
        drop: drop + offsetHeight * 0.07,
      });
      if (loose) body.current.unhook();
      draw();
      room.dataset.ready = "";
      if (still()) return;
      // Someone just hung it.
      if (first) body.current.push(420);
      wake();
    };
    lay();
    const watch = new ResizeObserver(lay);
    watch.observe(room);
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      // The next page is there: the shutter, if it is down, may rise.
      liftShutter();
    };
  }, [draw, wake]);

  const door = useMemo<Door>(() => {
    const move = (act: (sign: Hanging) => void) => {
      if (!body.current || still()) return;
      act(body.current);
      wake();
    };
    return {
      say: setWords,
      knock: () =>
        move((sign) => sign.push((Math.random() < 0.5 ? -1 : 1) * 46)),
      refuse() {
        setWords("Pas la bonne clé.");
        move((sign) => {
          sign.push(-900);
          sign.unhook();
        });
      },
      settle() {
        setWords(GREETING);
        move((sign) => sign.rehang());
      },
      open(enter) {
        const face = plate.current;
        if (!face || !body.current || still()) return enter();
        body.current.rehang();
        turn.current.to = Math.PI;
        wake();
        window.setTimeout(() => {
          const radius = parseFloat(getComputedStyle(face).borderRadius);
          coverFrom(face.getBoundingClientRect(), radius).then(enter, enter);
        }, 760);
      },
    };
  }, [wake]);

  const reach = (event: PointerEvent<HTMLDivElement>) => {
    const box = wall.current!.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const held = useRef<{ u: number; v: number } | null>(null);
  const take = (event: PointerEvent<HTMLDivElement>) => {
    if (!body.current || still() || turn.current.to) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const at = reach(event);
    const { x, y, angle } = body.current.pose();
    const { offsetWidth: w, offsetHeight: h } = event.currentTarget;
    const [dx, dy] = [at.x - x, at.y - y];
    const clamp = (value: number) => Math.min(1, Math.max(0, value));
    held.current = {
      u: clamp((dx * Math.cos(angle) + dy * Math.sin(angle)) / w + 0.5),
      v: clamp((dy * Math.cos(angle) - dx * Math.sin(angle)) / h + 0.5),
    };
    body.current.hold({ ...held.current, ...at });
    wake();
  };
  const pull = (event: PointerEvent<HTMLDivElement>) => {
    if (held.current) body.current?.hold({ ...held.current, ...reach(event) });
  };
  const release = () => {
    held.current = null;
    body.current?.hold(null);
  };

  return (
    <DoorContext value={door}>
      <div className={styles.stage}>
        <div ref={wall} className={styles.wall} aria-hidden="true">
          <i className={styles.sun} />
          <div ref={shade} className={styles.shade} />
          <svg className={styles.cords}>
            {[2, 3].map((n) => (
              <path
                key={n}
                ref={(node) => {
                  ropes.current[n] = node;
                }}
                className={styles.cordShade}
              />
            ))}
          </svg>
          <div
            ref={plate}
            className={styles.plate}
            onPointerDown={take}
            onPointerMove={pull}
            onPointerUp={release}
            onPointerCancel={release}
          >
            <div className={styles.front}>
              {/* eslint-disable-next-line @next/next/no-img-element -- One small file, already at its size. */}
              <img src="/brand/fleur.webp" alt="" draggable={false} />
              <b>Higani</b>
              <span key={words}>{words}</span>
            </div>
            <div className={styles.back}>Ouvert</div>
          </div>
          <svg className={styles.cords}>
            {[0, 1].map((n) => (
              <path
                key={n}
                ref={(node) => {
                  ropes.current[n] = node;
                }}
                className={styles.cord}
              />
            ))}
          </svg>
          <i className={styles.nail} />
        </div>
        <main className={styles.room}>{children}</main>
      </div>
    </DoorContext>
  );
}
