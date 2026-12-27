import { readyPassage } from "./passage";
import { createNuee, type Rift, type Shape, type SkyLook } from "./sky";

const clamp = (value: number, low = 0, high = 1) =>
  Math.min(high, Math.max(low, value));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * (3 - 2 * t);
/** Towards a value, the same whatever the rate of images. */
const near = (a: number, b: number, speed: number, dt: number) =>
  mix(a, b, 1 - Math.exp(-dt * speed));

/**
 * What the sky may write of an address: its first word, as a name. Read from
 * what is typed only; it says nothing of an account.
 */
export function nameOf(email: string) {
  const word = /^\p{L}{2,12}/u.exec(email.trim())?.[0];
  return word
    ? word[0]!.toLocaleUpperCase("fr") + word.slice(1).toLocaleLowerCase("fr")
    : "";
}

/** When space gives, after the breath it takes; when it is whole again. */
export const BREAK = 0.44;
export const WHOLE = 2.05;

/** The break, by the seconds since the refusal. */
export function breakAt(since: number): Omit<Rift, "force" | "seed"> {
  const after = since - BREAK;
  const shut = ease(clamp((since - 1.3) / (WHOLE - 1.3)));
  return {
    gather: after < 0 ? clamp(since / BREAK) ** 3 : Math.exp(-after * 14),
    grow: 1 - (1 - clamp(after / 0.2)) ** 3,
    open: after < 0 ? 0 : (1 - Math.exp(-after * 7)) * (1 - shut),
    // It lights as it runs, then once more as the two sides meet.
    spark:
      after < 0
        ? 0
        : Math.exp(-after * 5) +
          0.8 * Math.exp(-(((since - WHOLE) / 0.13) ** 2)),
  };
}

export type DoorScene = NonNullable<ReturnType<typeof createScene>>;

/** The door: the landing page's black hole, which the form drives. */
export function createScene(
  canvas: HTMLCanvasElement,
  flower: HTMLImageElement,
  still: boolean,
) {
  const sky = createNuee(canvas, { still });
  if (!sky) return null;

  const shapes = new Map<string, Shape>();
  let place = lay();
  let from = "flower";
  let to = "flower";
  let want = "flower";
  let k = 1;
  let name = "";
  let ready = 0;
  let mood: "calm" | "wait" | "refused" | "enter" | "away" = "calm";
  let since = 0;
  // The hole itself never bends nor moves: what happens, happens inside.
  let born = Number(still);
  let next = "";
  // The break runs on its own clock: typing again does not cut it short.
  let force = 0;
  let hit = 0;
  let seed = 1;
  // 1: the hole is gone, the page is dark, one word in its middle.
  let away = 0;
  let glow = still ? 1 : 0;
  let seg: [number, number] = [0, 0];
  let pulse = 0;
  let frame = 0;
  let last = 0;
  let enter: (() => void) | null = null;

  // The stylesheet places the hole, for the fallback and for the sky at once:
  // the flower's own box is its middle.
  function lay() {
    const [w, h] = sky!.size;
    const { offsetLeft: x, offsetTop: y, offsetWidth } = flower;
    const r = offsetWidth / 1.18;
    const wide = w >= 1024;
    return {
      w,
      h,
      x,
      y,
      r,
      horizon: y + r * (wide ? 0.89 : 0.94),
      word: wide ? r * 2 : Math.min(w - 56, r * 2.7),
    };
  }

  function shape(key: string) {
    let made = shapes.get(key);
    if (made) return made;
    if (key === "flower") made = sky!.shapes.cutout(flower, place.r * 1.18);
    else if (key === "seed") made = sky!.shapes.disc(place.r * 0.035);
    else if (key === "disc") made = sky!.shapes.disc(place.r);
    else if (key[0] === "#") {
      const wide = Math.min(place.w - 48, 820);
      made = sky!.shapes.word(key.slice(1), wide, wide * 0.4);
    } else
      made = sky!.shapes.word(
        key.slice(1),
        place.word,
        place.r * (key.includes(" ") ? 1.05 : 0.8),
        { red: key[0] === "!" ? 1 : 0.07 },
      );
    // The last few only: every name on its way to the right one is a drawing.
    for (const [old, drawn] of shapes)
      if (shapes.size > 5 && ![from, to, want].includes(old)) {
        drawn.drop();
        shapes.delete(old);
      }
    shapes.set(key, made);
    return made;
  }

  const rest = () => (name ? `:${name}` : "flower");

  function draw(dt: number) {
    since += dt;
    hit += dt;
    if (hit > 3) force = 0;
    if (k >= 1 && want !== to) {
      from = to;
      to = want;
      k = 0;
    }
    if (still) k = 1;
    k = Math.min(1, k + dt / (to === "seed" ? 0.34 : force ? 0.8 : 0.95));

    born = near(born, 1, 3.4, dt);
    // Everything falls to a point; space breaks; the word comes out of it.
    if (next && hit > BREAK) {
      if (hit - dt <= BREAK) sky!.burst(0.9);
      want = next;
      next = "";
    }
    const broken = force > 0 && !still;
    const rift = broken ? { ...breakAt(hit), force, seed } : undefined;
    const gone = mood === "away" && (still || since > 1);
    away = still ? Number(gone) : near(away, Number(gone), 4.5, dt);
    glow = near(glow, 1, 1.6, dt);
    pulse = near(pulse, 0, 6, dt);
    if (mood === "wait") {
      const turn = (since * 0.85) % 1;
      seg = [ease(clamp(turn * 1.7 - 0.7)), ease(clamp(turn * 1.7))];
    } else {
      const goal =
        mood === "refused"
          ? since < 1.1
            ? 1
            : 0
          : mood === "enter"
            ? 1
            : mood === "away"
              ? 0
              : ready;
      seg = [
        near(seg[0], 0, 9, dt),
        near(seg[1], goal, mood === "refused" ? 14 : 7, dt),
      ];
    }

    const dive = mood === "enter" ? clamp((since - 0.26) / 1.05) : 0;
    const pull = dive ** 3;
    const { w, h, x, y, r } = place;
    const look: SkyLook = {
      x: mix(x, w / 2, ease(dive)),
      y: mix(y, h * 0.42, ease(dive)),
      r: mix(r, Math.hypot(w, h) * 1.05, pull) * born * (1 - away * 0.995),
      horizon: mix(place.horizon, h * 2.4, Math.max(pull, away)),
      lum:
        (glow * (0.86 + pulse * 0.3) + dive * 0.25) *
        (1 - away) *
        (1 - 0.55 * (rift?.gather ?? 0)),
      shock: broken ? clamp((hit - BREAK) / 0.9) || 1 : 1,
      // Past both ends when it is whole: no seam at the top.
      seg:
        seg[1] > 0.9 && seg[0] < 0.1
          ? [-0.04, 1.04]
          : seg[1] - seg[0] < 0.01
            ? [0, 0]
            : seg,
      refl: 0.55,
      dawn: 0,
    };
    // Its grains come at us: past them, the dark, then the day.
    const at: [number, number, number] = [
      mix(look.x, w / 2, away),
      mix(look.y, h * 0.42, away),
      // Out of the break, from far behind the glass.
      broken && hit > BREAK && mood === "refused"
        ? -900 * (1 - clamp((hit - BREAK) / 0.75)) ** 2
        : pull * 900,
    ];
    sky!.frame(dt, {
      A: shape(from),
      B: shape(to),
      k,
      at,
      to: at,
      spin: 0.5,
      spin2: 0.5,
      scale: 1,
      scale2: 1,
      dim: 1,
      swirl: force || mood === "enter" ? 0.12 : undefined,
      rift,
      sky: look,
    });
    if (enter) {
      readyPassage()?.follow({ x: look.x, y: look.y, r: look.r, dive });
      if (dive >= 1) {
        const go = enter;
        enter = null;
        go();
      }
    }
  }

  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    draw(dt);
  }
  function play() {
    if (still) return draw(0.03);
    cancelAnimationFrame(frame);
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }
  const show = (key: string) => {
    want = key;
    if (still) draw(0.03);
  };
  /** To the point first, then the word. */
  const fall = (word: string) => {
    if (still) return show(word);
    show("seed");
    k = 1;
    next = word;
  };
  const feel = (now: typeof mood) => {
    mood = now;
    since = 0;
    next = "";
    // Not broken yet: nothing breaks. Broken: it closes from where it is.
    if (hit < BREAK) force = 0;
    else hit = Math.max(hit, 1.3);
  };

  play();
  return {
    play,
    pause: () => cancelAnimationFrame(frame),
    resize() {
      const [w, h] = sky.size;
      // The bars of a phone's browser come and go: the drawing stays.
      if (canvas.clientWidth === w && Math.abs(canvas.clientHeight - h) < 1)
        return;
      sky.resize();
      place = lay();
      for (const drawn of shapes.values()) drawn.drop();
      shapes.clear();
      if (still) draw(0.03);
    },
    point: sky.point,
    /** Each key falls in: the ring answers. */
    typed(email: string, password: string) {
      pulse = 1;
      name = nameOf(email);
      ready = (/.@.+\../.test(email) ? 0.5 : 0) + (password ? 0.5 : 0);
      if (mood === "refused") feel("calm");
      show(rest());
    },
    missing() {
      pulse = 1.6;
      sky.burst(0.3);
    },
    wait() {
      feel("wait");
      if (!still) readyPassage();
      show("disc");
    },
    /** `strength`, 0–1: each time space tears a little wider. */
    refuse(word: string, strength: number) {
      feel("refused");
      force = strength;
      hit = 0;
      seed += 13;
      fall(`!${word}`);
    },
    /** The door shuts for good, for a while. */
    away() {
      feel("away");
      force = 1.5;
      hit = 0;
      seed += 13;
      fall("#Peace.");
    },
    calm() {
      feel("calm");
      show(rest());
    },
    open(next: () => void) {
      if (still || !readyPassage()) return next();
      feel("enter");
      force = 0;
      // Everything falls to a point: the galaxy we go to is born there.
      show("seed");
      k = 1;
      enter = next;
    },
    free() {
      cancelAnimationFrame(frame);
      for (const drawn of shapes.values()) drawn.drop();
      sky.free();
    },
  };
}
