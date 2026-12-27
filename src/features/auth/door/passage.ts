import styles from "./door.module.css";
import { createWarp } from "./warp";

// Through the hole: what is on its other side is seen as it grows, then we
// are in it for as long as the next page takes to come, then the light at the
// end opens on that page. It lives outside React, on the body: the page that
// started it is gone when it ends.

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** The shortest time inside, once the hole is all around: seconds. */
const INSIDE = 0.55;

/** The way out, by the seconds since it began. */
export function outAt(since: number) {
  const gone = clamp((since - 0.16) / 1);
  return {
    lit: clamp(since / 0.3) ** 2,
    /** 1: the opening is wider than the screen. */
    open: gone ** 3,
    spill: 0.55 * (1 - gone) ** 1.4,
    done: gone >= 1,
  };
}

type Hole = { x: number; y: number; r: number; dive: number };
type Passage = ReturnType<typeof make>;

let passage: Passage = null;

function make() {
  const canvas = document.createElement("canvas");
  canvas.className = styles.passage!;
  canvas.setAttribute("aria-hidden", "true");
  const warp = createWarp(canvas);
  if (!warp) return null;
  document.body.append(canvas);

  let hole: Hole = { x: 0, y: 0, r: 0, dive: 0 };
  let sharp = Math.min(window.devicePixelRatio || 1, 1.5);
  let [t, way, wide, slow, steady] = [0, 0, 0, 0, 0];
  let inside = 0;
  let arrived = -1;
  let out = -1;
  let frame = 0;
  let last = 0;

  function size() {
    canvas.width = Math.round(window.innerWidth * sharp);
    canvas.height = Math.round(window.innerHeight * sharp);
  }

  function draw(dt: number) {
    const { innerWidth: w, innerHeight: h } = window;
    const { x, y, r, dive } = hole;
    const end = out < 0 ? { lit: 0, open: 0, spill: 0 } : outAt(out);
    const far = Math.hypot(w, h);
    t += dt;
    way += dt * (0.25 + 1.5 * dive ** 2 + 1.3 * end.lit);
    // It comes nearer all along, slower than the hole itself.
    wide =
      dive < 1
        ? Math.min(r * 0.62, Math.min(w, h) * 0.6)
        : wide * Math.exp(dt * (0.3 + 1.6 * end.lit));
    warp!.draw({
      t,
      way,
      wide,
      res: [w, h],
      center: [x, y],
      lean: [Math.sin(t * 0.7) * 0.2, 0],
      radius: dive < 1 ? r : far * 4,
      clear: clamp((dive - 0.08) / 0.4),
      fast: dive ** 1.6,
      lit: end.lit,
      exit: end.open * far * 0.75,
      spill: end.spill,
    });
  }

  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    const real = (now - last) / 1000;
    last = now;
    // Fewer pixels rather than fewer images.
    slow = slow * 0.9 + Math.min(real, 0.1) * 0.1;
    if (slow > 0.026 && sharp > 0.7) {
      sharp *= 0.75;
      slow = 0;
      size();
    }
    if (hole.dive >= 1) inside += real;
    if (arrived >= 0) {
      arrived += real;
      steady = real < 0.034 ? steady + 1 : 0;
      // It opens once the new page has finished its first work: never by jerks.
      if (out < 0 && inside > INSIDE && (steady > 4 || arrived > 1)) out = 0;
      else if (out >= 0) out += Math.min(real, 0.04);
    }
    if (out >= 0 && outAt(out).done) return free();
    draw(Math.min(real, 0.05));
  }

  function free() {
    cancelAnimationFrame(frame);
    window.clearTimeout(giveUp);
    window.removeEventListener("resize", size);
    warp!.free();
    canvas.remove();
    if (passage === self) passage = null;
  }

  let giveUp = 0;
  size();
  window.addEventListener("resize", size);
  // Once for nothing: some browsers finish preparing a program at its first image.
  draw(0);
  const self = {
    free,
    get inside() {
      return hole.dive >= 1;
    },
    follow(next: Hole) {
      hole = next;
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
      // A page that never comes: asked for again the plain way.
      if (hole.dive >= 1 && !giveUp)
        giveUp = window.setTimeout(
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- The router is what did not answer.
          () => window.location.assign("/app"),
          20_000,
        );
    },
    arrive() {
      window.clearTimeout(giveUp);
      arrived = Math.max(arrived, 0);
    },
  };
  return self;
}

/** Made while the answer is awaited, so that nothing stutters after it. */
export function readyPassage() {
  try {
    return (passage ??= make());
  } catch (error) {
    console.error("No way through: the page changes at once", error);
    return null;
  }
}

/** The next page is there. */
export function leavePassage() {
  if (passage?.inside) passage.arrive();
  else passage?.free();
}
