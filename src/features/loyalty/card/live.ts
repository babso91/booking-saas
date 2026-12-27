import {
  loadFaces,
  metals,
  drawMotif,
  printCard,
  type Holder,
  type PrintedLook,
} from "./print";
import { createScene, type Pose, type Room, type Scrap } from "./scene";

// The card in the hand: it follows the finger, turns over, settles like a
// real one. No React here: one frame loop owns it, at the screen's pace.

type Grain = Scrap & {
  vx: number;
  vy: number;
  vz: number;
  sa: number;
  sb: number;
  sc: number;
  age: number;
  life: number;
};
export type Tile = {
  canvas: HTMLCanvasElement;
  look: PrintedLook;
  pose: Pose;
  zoom?: number;
  /** Dressed with the same print as the one before: only its matter differs. */
  same?: boolean;
};

const SPRING = 95;
const IDLE = 9_000; // ms without a hand on it: it rests, and the phone too
const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));
// iOS keeps the memory of a canvas until it has no size.
const free = (sheets: HTMLCanvasElement[]) =>
  sheets.forEach((sheet) => (sheet.width = sheet.height = 0));

type Orientation = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<"granted" | "denied">;
};

export type LiveCard = NonNullable<ReturnType<typeof createLiveCard>>;

/** null: this device cannot draw it (its flat print is shown instead). */
export function createLiveCard(
  canvas: HTMLCanvasElement,
  {
    still,
    onTurn,
    room,
  }: {
    /** Less motion: no swing, no breath, nothing thrown. */
    still: boolean;
    onTurn: (turned: boolean) => void;
    /** The part of the canvas left to the card, in CSS pixels. */
    room: () => Room;
  },
) {
  const scene = createScene(canvas);
  if (!scene) return null;
  let worn: { look: PrintedLook; holder: Holder } | null = null;
  let dirty: false | "both" | "front" = false;
  let jobs: (() => void)[] = [];
  let ended = false;
  let seen = true;

  let ry = still ? 0 : -2.6;
  let rx = still ? 0 : 0.5;
  let y = still ? 0 : -0.5;
  let vy = 0;
  let vx = 0;
  let vyy = 0;
  let goal = 0;
  let swapAt: number | null = null;
  let lean: [number, number] = [0, 0];
  let tilt: [number, number] = [0, 0];
  let tiltNow: [number, number] = [0, 0];
  let light = -9;
  let grains: Grain[] = [];
  let show: ((now: number) => void) | null = null;
  let held: {
    id: number;
    x: number;
    y: number;
    ry: number;
    rx: number;
    moved: number;
    trail: [number, number, number][];
  } | null = null;
  let running = 0;
  let last = 0;
  let frames = 0;
  let spent = 0;
  let eased = 0;
  let touched = performance.now();
  let breath = still ? 0 : 1;

  function press(side?: "front") {
    dirty = false;
    if (!worn) return;
    const sheets = printCard(worn.look, worn.holder, { side });
    scene!.dress(worn.look, sheets);
    free(sheets);
  }
  function place() {
    if (ended || !canvas.clientWidth) return;
    scene!.frame(room());
    wake();
  }
  function wake() {
    touched = performance.now();
    run();
  }
  function run() {
    if (running || ended || !seen || !worn) return;
    last = performance.now();
    running = requestAnimationFrame(tick);
  }

  function tick(now: number) {
    running = 0;
    const lived = now - last;
    const whole = Math.min(lived / 1000, 0.05);
    last = now;
    if (dirty) press(dirty === "front" ? "front" : undefined);
    // One small picture a frame, drawn before the card itself.
    if (jobs.length) jobs.shift()!();
    else if (lived < 100 && eased < 2) {
      frames += 1;
      spent += lived;
      if (frames === 60) {
        if (spent / 60 > 23 && scene!.ease()) {
          eased += 1;
          scene!.frame(room());
        }
        frames = spent = 0;
      }
    }
    const awake = !still && now - touched < IDLE ? 1 : 0;
    breath += (awake - breath) * (1 - Math.exp(-whole * 1.8));
    tiltNow = tiltNow.map(
      (v, i) => v + (tilt[i]! - v) * (1 - Math.exp(-whole * 11)),
    ) as [number, number];
    // Small fixed steps: the spring is the same at 60 and 120 Hz.
    for (let left = whole; left > 0; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      if (!held) {
        const soft = (still ? 2 : 1.45) * Math.sqrt(SPRING); // 2: no bounce
        vy += ((goal - ry) * SPRING - vy * soft) * h;
        ry += vy * h;
        vx += ((lean[1] - rx) * SPRING - vx * soft) * h;
        rx += vx * h;
      }
      vyy += ((held ? 0.03 : 0) - y) * 70 * h - vyy * 13 * h;
      y += vyy * h;
    }
    if (swapAt !== null && ry > swapAt) {
      swapAt = null;
      press();
    }
    show?.(now);
    for (const p of grains) {
      p.age += whole;
      p.vx *= 1 - whole * 0.9;
      p.vy = p.vy * (1 - whole * 0.9) - 2.7 * whole;
      p.vz *= 1 - whole * 1.6;
      p.x += p.vx * whole;
      p.y += p.vy * whole;
      p.z += p.vz * whole;
      p.a += p.sa * whole;
      p.b += p.sb * whole;
      p.c += p.sc * whole;
      p.fade = Math.min(1, (p.life - p.age) * 3);
    }
    grains = grains.filter((p) => p.age < p.life);
    const t = now / 1000;
    const idle = held ? 0 : breath;
    scene!.draw(
      {
        rx: rx + idle * Math.sin(t * 0.83) * 0.045 + tiltNow[1],
        ry:
          ry +
          idle * Math.sin(t * 0.61) * 0.1 +
          (held ? 0 : lean[0]) +
          tiltNow[0],
        rz: breath * Math.sin(t * 0.47) * 0.012,
        y: y + breath * Math.sin(t * 0.9) * 0.008,
        lx: tiltNow[1] * 0.6,
        ly: -tiltNow[0] * 0.6 + breath * Math.sin(t * 0.35) * 0.12,
        sweep: light,
      },
      grains,
    );
    const moving =
      held ||
      dirty ||
      jobs.length ||
      show ||
      grains.length ||
      breath > 0.004 ||
      Math.abs(tilt[0] - tiltNow[0]) + Math.abs(tilt[1] - tiltNow[1]) > 0.002 ||
      Math.abs(vy) + Math.abs(vx) + Math.abs(vyy) > 0.002 ||
      Math.abs(goal - ry) > 0.001;
    if (moving && seen && !ended && !document.hidden)
      running = requestAnimationFrame(tick);
  }

  const turned = () => Math.cos(goal) < 0;
  function flip(way = 1) {
    // Caught in the middle of a change: the new print is put on at once.
    if (swapAt !== null) {
      swapAt = null;
      dirty = "both";
    }
    goal = Math.round(goal / Math.PI) * Math.PI + way * Math.PI;
    if (still) {
      ry = goal;
      vy = 0;
    }
    onTurn(turned());
    wake();
  }

  const down = (e: PointerEvent) => {
    if (held || e.button) return;
    canvas.setPointerCapture(e.pointerId);
    if (swapAt !== null) {
      swapAt = null;
      dirty = "both";
    }
    ry += lean[0];
    lean = [0, 0];
    held = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      ry,
      rx,
      moved: 0,
      trail: [[performance.now(), ry, rx]],
    };
    wake();
  };
  const move = (e: PointerEvent) => {
    if (!held) {
      if (e.pointerType !== "mouse" || still) return;
      const box = canvas.getBoundingClientRect();
      const at = room();
      const from = (point: number, start: number, size: number) =>
        clamp((point - start - size / 2) / size, 0.5);
      lean = [
        from(e.clientX - box.left, at.x, at.width) * 0.7,
        from(e.clientY - box.top, at.y, at.height) * 0.5,
      ];
      return wake();
    }
    if (e.pointerId !== held.id) return;
    const [dx, dy] = [e.clientX - held.x, e.clientY - held.y];
    held.moved = Math.max(held.moved, Math.hypot(dx, dy));
    const reach = scene.unit * 0.55;
    ry = held.ry + dx / reach;
    // Up and down: it resists, and never flips.
    rx = Math.tanh((held.rx + dy / reach) / 0.85) * 0.85;
    held.trail.push([performance.now(), ry, rx]);
    if (held.trail.length > 6) held.trail.shift();
    touched = performance.now();
  };
  const drop = (e: PointerEvent) => {
    if (!held || e.pointerId !== held.id) return;
    const { moved, trail, x } = held;
    held = null;
    if (moved < 7 && e.type === "pointerup") {
      const box = canvas.getBoundingClientRect();
      const at = room();
      return flip(x < box.left + at.x + at.width / 2 ? -1 : 1);
    }
    const [t0, y0, x0] = trail[0]!;
    const span = Math.max((performance.now() - t0) / 1000, 0.016);
    vy = clamp((ry - y0) / span, 16);
    vx = clamp((rx - x0) / span, 9);
    goal = Math.round((ry + vy * 0.16) / Math.PI) * Math.PI; // where the throw carries it
    onTurn(turned());
    wake();
  };
  const leave = () => {
    if (held) return;
    lean = [0, 0];
    wake();
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", drop);
  canvas.addEventListener("pointercancel", drop);
  canvas.addEventListener("pointerleave", leave);
  document.addEventListener("visibilitychange", wake);
  const size = new ResizeObserver(place);
  size.observe(canvas);
  // Out of sight, it costs nothing.
  const sight = new IntersectionObserver(([entry]) => {
    seen = entry!.isIntersecting;
    if (seen) wake();
  });
  sight.observe(canvas);

  // The phone itself: the light follows how it is held.
  let rest: [number, number] | null = null;
  const sense = ({ beta, gamma }: DeviceOrientationEvent) => {
    if (beta === null || gamma === null) return;
    rest ??= [gamma, beta];
    // « Level » slowly becomes the way she holds it.
    rest = [
      rest[0] + (gamma - rest[0]) * 0.006,
      rest[1] + (beta - rest[1]) * 0.006,
    ];
    const next: [number, number] = [
      clamp((gamma - rest[0]) / 40, 0.75),
      clamp((beta - rest[1]) / 45, 0.6),
    ];
    const shift = Math.abs(next[0] - tilt[0]) + Math.abs(next[1] - tilt[1]);
    if (shift < 0.006) return;
    tilt = next;
    // A real move wakes it; a hand that only trembles does not.
    if (shift > 0.03) touched = performance.now();
    run();
  };
  const listen = () => addEventListener("deviceorientation", sense);
  const Tilt =
    !still &&
    isSecureContext &&
    matchMedia("(pointer: coarse)").matches &&
    "DeviceOrientationEvent" in window
      ? (DeviceOrientationEvent as Orientation)
      : null;
  if (Tilt && !Tilt.requestPermission) listen();

  function burst(look: PrintedLook) {
    const own = look.motif === "logo" && !!look.logo;
    const sheet = Object.assign(document.createElement("canvas"), {
      width: 256,
      height: 256,
    });
    drawMotif(
      sheet,
      look,
      look.motif === "aucun" ? "eclat" : look.motif,
      "#ffffff",
    );
    scene!.scraps(sheet);
    free([sheet]);
    const some = (a: number, b: number) => a + Math.random() * (b - a);
    const gold = look.metal && metals[look.metal];
    const colours = gold
      ? [gold, gold, look.one]
      : [look.one, look.two, look.one];
    grains = Array.from({ length: 54 }, (_, i) => {
      const x = some(-0.45, 0.45);
      const up = some(-0.6, 0.7);
      return {
        x,
        y: up,
        z: some(0.05, 0.2),
        vx: x * some(1.4, 3.4),
        vy: some(0.5, 2.3) + up * 0.7,
        vz: some(0.4, 2.6),
        a: some(0, 6),
        b: some(0, 6),
        c: some(0, 6),
        sa: some(-7, 7),
        sb: some(-7, 7),
        sc: some(-3, 3),
        r: some(0.03, 0.078),
        colour: colours[i % 3]!,
        own,
        age: 0,
        life: some(1.5, 2.6),
        fade: 1,
      };
    });
  }

  let asked = 0;
  return {
    /** True where the phone must be asked before following its moves (iOS). */
    canAskTilt: !!Tilt?.requestPermission,
    async askTilt() {
      const said = await Tilt!.requestPermission!().catch(() => "denied");
      if (said === "granted" && !ended) listen();
    },
    flip,
    place,
    /**
     * `spin`: it turns once and comes back changed; `swing`: a small move,
     * for the light to pass over the matter.
     */
    async print(
      look: PrintedLook,
      holder: Holder,
      how?: "spin" | "swing" | undefined,
    ) {
      const mine = (asked += 1);
      await loadFaces(look, `${look.salon} ${look.letter}`);
      if (ended || mine !== asked) return;
      const first = !worn;
      worn = { look, holder };
      show = null;
      light = -9;
      if (first) {
        press();
        scene.frame(room());
      } else if (how === "spin" && !still) {
        dirty = false;
        goal = (Math.ceil(ry / (2 * Math.PI) - 0.25) + 1) * 2 * Math.PI;
        swapAt = ry + (goal - ry) / 2;
        onTurn(false);
      } else {
        dirty = "both";
        if (how === "swing" && !still && !held) vy += 5;
      }
      wake();
    },
    /** Real renders for the workshop's buttons, one a frame. */
    tiles(list: Tile[]) {
      jobs = list.map(({ canvas: target, look, pose, zoom, same }) => () => {
        if (!same) {
          const sheets = printCard(look, worn!.holder, {
            k: zoom ? 0.6 : 0.32,
          });
          scene.try(sheets);
          free(sheets);
        }
        scene.snapshot(look, target, pose, zoom);
      });
      wake();
    },
    /** A visit: light runs over it, points come in, the reward bursts out. */
    visit(balance: number, done: () => void) {
      if (!worn || show) return;
      const { look, holder } = worn;
      const from = holder.balance;
      if (still) {
        worn = { look, holder: { ...holder, balance } };
        dirty = "both";
        wake();
        return done();
      }
      goal = Math.round(goal / (2 * Math.PI)) * 2 * Math.PI;
      onTurn(false);
      const start = performance.now() + 250;
      let printed = 0;
      show = (now) => {
        const t = Math.min((now - start) / 1150, 1);
        if (t < 0) return;
        light = -1.25 + t * 2.6;
        const at = Math.round(from + (balance - from) * (1 - (1 - t) ** 3));
        if (at !== worn!.holder.balance && now - printed > 42 && t < 1) {
          printed = now;
          worn = { look, holder: { ...holder, balance: at } };
          press("front");
        }
        if (t < 1) return;
        show = null;
        light = -9;
        worn = { look, holder: { ...holder, balance } };
        press();
        goal += 2 * Math.PI;
        vyy += 2.4;
        burst(look);
        done();
      };
      wake();
    },
    end() {
      ended = true;
      cancelAnimationFrame(running);
      size.disconnect();
      sight.disconnect();
      removeEventListener("deviceorientation", sense);
      document.removeEventListener("visibilitychange", wake);
      scene.end();
    },
  };
}
