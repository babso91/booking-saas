// Ported from the universes' lab: plain JavaScript, typed beside it (engine.d.ts).
// The engine. It knows the page (scroll, sections, photos), the hand (finger,
// tilt) and the booking; a universe only knows its own matter. One contract:
//   make(kit, look) → { step(f), draw(f), moment(name, data) }
// so a new universe never touches the page, and the page never waits for it.
import { makeKit } from "./gl";

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** The same draw for the same name: her flower is always her flower. */
export function seeded(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h ^= h >>> 13;
    return ((h = Math.imul(h, 3266489909) ^ (h >>> 16)) >>> 0) / 4294967296;
  };
}

/** response in seconds, damping 1 = no bounce. Redirected mid-flight, it keeps its speed. */
export class Spring {
  constructor(value = 0, response = 0.4, damping = 1) {
    this.v = value;
    this.to = value;
    this.speed = 0;
    this.k = ((2 * Math.PI) / response) ** 2;
    this.c = (4 * Math.PI * damping) / response;
  }
  step(dt) {
    this.speed += ((this.to - this.v) * this.k - this.speed * this.c) * dt;
    this.v += this.speed * dt;
    return this.v;
  }
  get still() {
    return Math.abs(this.to - this.v) < 0.001 && Math.abs(this.speed) < 0.001;
  }
}

export function createEngine(canvas, page) {
  const gone = new AbortController(),
    on = { signal: gone.signal },
    soft = { ...on, passive: true };
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let kit = null,
    world = null,
    look = null,
    universe = null,
    frame = 0,
    last = 0,
    quality = 1,
    slow = 0,
    idle = 0,
    odd = false,
    tried = 0,
    seen = 0,
    capped = 0,
    nap = Infinity;
  const cover = new Spring(0, 0.85, 1),
    roll = new Spring(0, 0.25, 1);
  const f = {
    t: 0,
    dt: 0,
    quality: 1,
    w: 1,
    h: 1,
    dpr: 1,
    scroll: 0,
    speed: 0,
    page: 1,
    zones: {},
    /** Her site: what a universe reads by itself. */
    root: page,
    /** What each section stands on, from the top of the page; where it first gets deep. */
    grounds: [],
    deep: Infinity,
    slots: [],
    plates: [],
    /** Long texts: the matter keeps quiet behind them. */
    rests: [],
    cover: 0,
    room: 0,
    still: calm.matches,
    hand: { x: -999, y: -999, vx: 0, vy: 0, down: false, near: 0 },
    tilt: [0, 0],
  };

  /** Where things are on the page, in page pixels: read once, never while scrolling. */
  function measure() {
    f.w = canvas.clientWidth;
    f.h = canvas.clientHeight;
    f.page = document.documentElement.scrollHeight;
    f.zones = {};
    f.slots = [];
    f.grounds = [...page.querySelectorAll("[data-ground]")].map((el) => ({
      kind: el.dataset.ground,
      top: el.getBoundingClientRect().top + scrollY,
    }));
    f.deep = f.grounds.find(({ kind }) => kind === "deep")?.top ?? Infinity;
    f.rests = [...page.querySelectorAll("[data-rest]")].map((el) => {
      const b = el.getBoundingClientRect();
      return { top: b.top + scrollY, height: b.height };
    });
    for (const el of page.querySelectorAll("[data-zone]")) {
      const b = el.getBoundingClientRect();
      f.zones[el.dataset.zone] = { top: b.top + scrollY, height: b.height };
    }
    for (const el of page.querySelectorAll("[data-slot]")) {
      const b = el.getBoundingClientRect(),
        img = el.querySelector("img");
      if (b.width && img?.naturalWidth)
        f.slots.push({
          x: b.left,
          y: b.top + scrollY,
          w: b.width,
          h: b.height,
          img,
          el,
        });
    }
    f.plates = [...page.querySelectorAll("[data-plate]")].map((el) => {
      const b = el.getBoundingClientRect();
      return { el, x: b.left, y: b.top + scrollY, w: b.width, h: b.height };
    });
    const dpr = Math.min(devicePixelRatio || 1, 2) * quality;
    f.quality = quality;
    const W = Math.round(f.w * dpr),
      H = Math.round(f.h * dpr);
    f.dpr = dpr;
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    world?.measure?.(f);
    idle = 0;
  }

  function tick(now) {
    frame = requestAnimationFrame(tick);
    pass(now);
  }
  function pass(now) {
    const raw = (now - last) / 1000;
    last = now;
    if (!world || document.hidden) return;
    // Without motion, or once it may rest, an image only when something changed.
    if (
      idle > (f.still ? Math.min(0.6, nap) : nap) &&
      Math.abs(scrollY - f.scroll) < 0.5
    )
      return;
    // At rest, half the images are enough: the battery is hers.
    idle += raw;
    odd = !odd;
    if (idle > 3 && odd && !f.still) {
      last = now - raw * 1000;
      return;
    }
    // Too heavy for this phone: fewer pixels rather than fewer images.
    if (raw < 0.1 && f.t > 1) {
      const pace = idle > 3 ? raw / 2 : raw;
      slow = seen++ ? mix(slow, pace, 0.05) : pace;
      // Judged once settled. If fewer pixels change nothing, the phone is holding the pace back itself (low power): sharpness comes back.
      if (seen > 70) {
        seen = 0;
        if (tried && slow > tried * 0.9) {
          quality = 1;
          capped++;
          tried = 0;
          measure();
        } else if (capped < 2 && slow > 0.026 && quality > 0.5) {
          tried = slow;
          quality *= 0.85;
          measure();
        } else tried = 0;
      }
    }
    const dt = clamp(raw, 0.001, 0.04),
      y = window.scrollY;
    if (Math.abs(y - f.scroll) > 0.5) idle = 0;
    roll.to = clamp((y - f.scroll) / dt, -4000, 4000);
    roll.step(dt / 2);
    roll.step(dt / 2);
    f.dt = dt;
    // Time as she lives it, a slow phone's too: what must not wait counts on it.
    f.real = f.still ? 0 : raw;
    f.t += f.still ? 0 : dt;
    f.scroll = y;
    f.speed = f.still ? 0 : roll.v;
    page.toggleAttribute("data-moved", y > f.h * 0.14);
    cover.step(dt / 2);
    cover.step(dt / 2);
    f.cover = f.still ? cover.to : clamp(cover.v);
    if (!cover.still) idle = 0;
    f.hand.near = mix(
      f.hand.near,
      f.hand.x > -900 ? 1 : 0,
      1 - Math.exp(-dt * 6),
    );
    f.hand.vx *= Math.exp(-dt * 10);
    f.hand.vy *= Math.exp(-dt * 10);
    canvas.dataset.front = world.behind
      ? ""
      : f.cover > 0.002
        ? "cover"
        : world.front?.(f)
          ? "page"
          : "";
    world.step(f);
    const { gl } = kit;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(...(world.ground || [0, 0, 0, 0]));
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    world.draw(f);
  }

  /** The page wears its matter, or stands alone: every photo and her name shown. */
  function worn(yes) {
    page.toggleAttribute("data-matter", yes);
    canvas.style.visibility = yes ? "" : "hidden";
    if (!yes)
      for (const img of page.querySelectorAll("[data-slot] img"))
        img.style.opacity = "";
  }

  function undress() {
    world?.free?.();
    kit?.free();
    world = kit = null;
  }

  function dress() {
    undress();
    try {
      kit = makeKit(canvas);
      world = kit && universe.make(kit, look, f);
    } catch (e) {
      console.error(e);
    }
    worn(Boolean(world));
    measure();
    // With reduced motion, globals.css gives everything a transition of an instant: sizes are only true after it.
    settle();
  }

  const move = (e) => {
    const r = canvas.getBoundingClientRect(),
      x = e.clientX - r.left,
      y = e.clientY - r.top,
      h = f.hand,
      dt = Math.max((e.timeStamp - (h.at || 0)) / 1000, 0.008);
    if (h.x > -900) {
      h.vx = mix(h.vx, (x - h.x) / dt, 0.5);
      h.vy = mix(h.vy, (y - h.y) / dt, 0.5);
    }
    h.x = x;
    h.y = y;
    h.at = e.timeStamp;
    idle = 0;
  };
  addEventListener(
    "pointerdown",
    (e) => {
      f.hand.x = -999;
      move(e);
      f.hand.down = true;
      world?.press?.(f, e);
    },
    soft,
  );
  addEventListener("pointermove", move, soft);
  const up = (e) => {
    f.hand.down = false;
    world?.release?.(f);
    if (e.pointerType !== "mouse") f.hand.x = f.hand.y = -999;
  };
  addEventListener("pointerup", up, on);
  addEventListener("pointercancel", up, on);
  document.addEventListener("pointerleave", () => (f.hand.x = -999), on);
  addEventListener(
    "deviceorientation",
    (e) => {
      if (e.beta != null) {
        f.tilt = [clamp(e.gamma / 45, -1, 1), clamp((e.beta - 45) / 45, -1, 1)];
        if (Math.abs(e.gamma) > 12) idle = 0;
      }
    },
    on,
  );
  calm.addEventListener(
    "change",
    () => {
      f.still = calm.matches;
      idle = 0;
    },
    on,
  );
  canvas.addEventListener(
    "webglcontextlost",
    (e) => {
      e.preventDefault();
      world = null;
      worn(false);
    },
    on,
  );
  canvas.addEventListener("webglcontextrestored", dress, on);
  // A category unfolding moves the page at every image: read once it settles.
  let settling = 0;
  const settle = () => {
    clearTimeout(settling);
    settling = setTimeout(measure, 120);
  };
  const sized = new ResizeObserver(settle);
  sized.observe(page);
  addEventListener("resize", measure, on);
  // A photo that arrives late (load does not bubble: heard on its way down).
  page.addEventListener("load", settle, { ...on, capture: true });
  frame = requestAnimationFrame(tick);

  return {
    /** Puts the page in a universe, with her name, her colours, her photos. */
    use(nextUniverse, nextLook) {
      universe = nextUniverse;
      look = nextLook;
      quality = 1;
      tried = seen = capped = 0;
      dress();
    },
    measure,
    rest(seconds) {
      nap = seconds;
    },
    destroy() {
      gone.abort();
      sized.disconnect();
      clearTimeout(settling);
      cancelAnimationFrame(frame);
      const gl = kit?.gl;
      undress();
      worn(false);
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    },
    /** The matter covers the page (booking opens) or leaves it. */
    cover(on) {
      cover.to = on ? 1 : 0;
      idle = 0;
      if (f.still) cover.v = cover.to;
    },
    /** Something happened in the booking: the matter answers. */
    moment(name, data) {
      idle = 0;
      world?.moment?.(name, data, f);
    },
    /** Lets time go by at once: for checks, where a hidden tab hardly draws. */
    advance(seconds, pace = 60) {
      for (let i = 0; i < seconds * pace; i++) {
        idle = 0;
        pass(last + 1000 / pace);
      }
      last = performance.now();
    },
    /** Where the booking's content stops, and what is chosen so far: the matter may use what is left below. */
    room(y, pick) {
      f.room = y;
      f.pick = pick;
      idle = 0;
    },
  };
}
