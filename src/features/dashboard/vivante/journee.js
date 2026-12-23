// Her day as a matter: the hour written in grains, and under it every visit, a
// cluster of grains as long as it lasts. When the hour changes, only the
// figures that change let go and form again.
import {
  clamp,
  mix,
  seeded,
  smooth,
} from "@/features/experience/living/engine";
import { rgb } from "@/features/experience/living/gl";
import { flock } from "@/features/experience/living/swarm";

/** Écrin's dial (ecrin/dial.ts), in its own units: 300° round, its capsules in this band. */
const DIAL = { box: 556, radius: 216, band: 24, sweep: (5 * Math.PI) / 3 };
const FLAT = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** Of the grains: those that write the hour; the others are her day. */
const HOUR = 0.6;

/** Her figures, drawn from the app's own face (Archivo, 900, narrowest): Safari's canvas knows no width. Advance, then outline, in thousandths. */
const FIGURES = {
  0: [
    440,
    "M218 12Q155 12 117 -12Q79 -36 59 -82Q39 -128 32 -194Q25 -260 25 -344Q25 -428 32 -494Q40 -560 61 -606Q82 -652 121 -676Q160 -700 223 -700Q286 -700 324 -676Q362 -652 382 -606Q401 -560 408 -494Q415 -428 415 -344Q415 -260 408 -194Q400 -128 379 -82Q358 -36 320 -12Q281 12 218 12ZM220 -121Q234 -121 241 -132Q248 -144 250 -174Q253 -204 253 -258V-431Q253 -486 250 -515Q248 -544 241 -556Q234 -567 220 -567Q207 -567 200 -556Q192 -544 190 -515Q187 -486 187 -431V-258Q187 -204 190 -174Q192 -144 200 -132Q207 -121 220 -121Z",
  ],
  1: [
    440,
    "M49 0V-134H140V-466H49V-581Q80 -584 116 -600Q151 -616 186 -640Q220 -664 245 -689H303V-134H394V0Z",
  ],
  2: [
    440,
    "M26 0V-48Q26 -91 36 -128Q47 -164 64 -196Q82 -229 104 -258Q125 -287 146 -314Q174 -349 194 -378Q215 -408 227 -438Q239 -469 239 -506Q239 -524 237 -538Q235 -551 230 -559Q224 -567 211 -567Q200 -567 194 -559Q187 -551 184 -534Q181 -517 181 -489V-445H30Q29 -453 28 -465Q28 -477 28 -485Q28 -551 50 -599Q71 -647 114 -674Q157 -700 223 -700Q264 -700 296 -688Q329 -676 352 -652Q376 -628 388 -592Q401 -557 401 -511Q401 -466 393 -430Q385 -393 370 -362Q355 -330 332 -299Q309 -268 279 -233Q264 -217 251 -201Q238 -185 227 -169Q216 -153 207 -136H406V0Z",
  ],
  3: [
    440,
    "M214 12Q147 12 104 -12Q62 -37 42 -82Q22 -126 22 -185V-205H181V-189Q181 -160 188 -141Q195 -122 217 -122Q240 -122 247 -143Q254 -164 254 -210Q254 -234 250 -250Q247 -266 238 -274Q230 -283 215 -283H168V-412H210Q224 -412 230 -422Q237 -431 239 -450Q241 -470 241 -501Q241 -522 240 -536Q238 -551 232 -559Q227 -567 215 -567Q203 -567 197 -560Q191 -552 189 -539Q187 -526 187 -509V-497H36V-515Q36 -569 58 -611Q79 -653 121 -676Q163 -700 226 -700Q286 -700 326 -676Q367 -653 387 -612Q407 -571 407 -516Q407 -472 396 -442Q384 -411 368 -392Q352 -373 336 -363V-357Q372 -339 396 -301Q420 -263 420 -198Q420 -137 398 -90Q377 -42 332 -15Q286 12 214 12Z",
  ],
  4: [
    440,
    "M217 0V-137H13V-273Q35 -321 54 -386Q72 -452 86 -532Q100 -611 106 -700H273Q269 -667 258 -623Q248 -579 233 -530Q218 -480 200 -432Q183 -384 164 -342Q146 -300 128 -271H217V-331Q226 -351 239 -384Q252 -416 266 -456Q280 -496 292 -538Q305 -579 312 -615H379V-271H428V-137H379V0Z",
  ],
  5: [
    440,
    "M222 12Q158 12 113 -12Q68 -36 44 -86Q21 -136 21 -214H180Q180 -189 182 -168Q185 -147 193 -134Q201 -121 217 -121Q233 -121 240 -136Q248 -150 250 -174Q253 -198 253 -228Q253 -258 251 -281Q249 -304 242 -318Q235 -331 219 -331Q207 -331 200 -322Q192 -314 188 -302Q185 -291 183 -282L45 -303L64 -688H381V-552H196L189 -431Q198 -438 210 -444Q221 -451 235 -455Q249 -459 266 -459Q316 -459 349 -436Q382 -412 398 -360Q415 -309 415 -225Q415 -153 392 -100Q368 -46 325 -17Q282 12 222 12Z",
  ],
  6: [
    440,
    "M221 12Q171 12 134 -4Q96 -21 72 -60Q47 -99 34 -164Q22 -230 22 -327Q22 -435 35 -507Q48 -579 74 -622Q99 -664 136 -682Q174 -700 224 -700Q278 -700 318 -678Q357 -655 378 -604Q400 -553 400 -468H252Q252 -506 249 -528Q246 -549 238 -558Q231 -567 219 -567Q204 -567 196 -552Q188 -536 186 -498Q183 -459 183 -389Q191 -404 205 -415Q219 -426 238 -432Q256 -439 275 -439Q319 -439 350 -418Q382 -396 399 -350Q416 -305 416 -233Q416 -143 392 -89Q368 -35 324 -12Q281 12 221 12ZM221 -121Q237 -121 246 -130Q254 -140 257 -162Q260 -183 260 -220Q260 -252 257 -272Q254 -291 246 -300Q238 -309 222 -309Q206 -309 198 -300Q189 -291 186 -272Q183 -253 183 -222Q183 -184 186 -162Q188 -140 196 -130Q205 -121 221 -121Z",
  ],
  7: [
    440,
    "M90 0Q90 -81 102 -156Q113 -232 134 -302Q155 -372 182 -434Q210 -497 241 -552H30V-688H416V-597Q391 -550 367 -500Q343 -451 322 -398Q302 -346 287 -291Q272 -236 264 -178Q255 -120 255 -59V0Z",
  ],
  8: [
    440,
    "M220 12Q158 12 113 -10Q68 -32 44 -77Q20 -122 20 -190Q20 -252 43 -292Q66 -332 100 -349Q63 -376 45 -416Q27 -457 27 -500Q27 -569 52 -614Q77 -658 121 -679Q165 -700 220 -700Q276 -700 320 -679Q363 -658 388 -614Q413 -569 413 -500Q413 -457 396 -416Q378 -376 340 -349Q374 -332 397 -292Q420 -252 420 -190Q420 -122 396 -77Q372 -32 327 -10Q282 12 220 12ZM220 -119Q245 -119 250 -142Q255 -166 255 -206Q255 -247 250 -268Q245 -290 220 -290Q195 -290 190 -268Q185 -247 185 -206Q185 -166 190 -142Q195 -119 220 -119ZM220 -411Q243 -411 248 -430Q253 -450 253 -490Q253 -531 248 -550Q243 -569 220 -569Q197 -569 192 -550Q187 -531 187 -490Q187 -450 192 -430Q197 -411 220 -411Z",
  ],
  9: [
    440,
    "M214 12Q161 12 121 -10Q81 -33 60 -84Q38 -135 38 -220H186Q186 -183 190 -161Q193 -139 200 -130Q207 -121 219 -121Q235 -121 242 -136Q250 -152 252 -190Q255 -229 255 -299Q248 -285 234 -274Q219 -262 200 -256Q182 -249 163 -249Q120 -249 88 -270Q56 -292 39 -338Q22 -384 22 -455Q22 -546 46 -600Q70 -653 114 -676Q158 -700 217 -700Q267 -700 304 -684Q342 -667 366 -628Q391 -589 404 -524Q416 -459 416 -361Q416 -253 403 -181Q390 -109 364 -66Q339 -24 302 -6Q264 12 214 12ZM216 -379Q233 -379 241 -388Q249 -397 252 -416Q255 -435 255 -466Q255 -504 252 -526Q250 -548 242 -558Q234 -567 217 -567Q201 -567 192 -558Q184 -548 181 -526Q178 -505 178 -468Q178 -436 181 -416Q184 -397 192 -388Q200 -379 216 -379Z",
  ],
  ".": [222, "M40 0V-179H182V0Z"],
  "·": [210, "M34 -237V-416H176V-237Z"],
};

const journee = {
  make(kit, { colour, settled }) {
    const { gl } = kit,
      side = innerWidth > 900 ? 250 : 158,
      N = side * side,
      rnd = seeded("journée"),
      swarm = flock(kit, N, rnd),
      // Each grain keeps its own luck: a figure that stays does not stir.
      luck = Float32Array.from({ length: N * 3 }, rnd),
      place = new Float32Array(N * 4),
      paint = new Uint8Array(N * 4),
      tones = Object.fromEntries(
        ["main", "other", "ink", "loud"].map((k) => [k, rgb(colour[k])]),
      );
    const texture = () => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      for (const e of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
        gl.texParameteri(gl.TEXTURE_2D, e, gl.NEAREST);
      return t;
    };
    const P = texture(),
      C = texture();
    let day = null,
      said = "",
      origin = [0, 0],
      grip = 1,
      burst = 0;

    /** Where the ink of a figure is; more points on its edge, so that it reads sharp. */
    const figures = new Map();
    function figure(text, size, w, h) {
      const id = `${text}|${size}|${w}`;
      if (figures.has(id)) return figures.get(id);
      const q = Math.min(1, 190 / h),
        [advance, outline] = FIGURES[text] ?? FIGURES["·"],
        c = document.createElement("canvas");
      c.width = Math.ceil(w * q) + 2;
      c.height = Math.ceil(h * q) + 2;
      const x = c.getContext("2d", { willReadFrequently: true }),
        k = size / 1000;
      x.scale(q, q);
      // Centred on its line, as the page does: .878 above the baseline, .21 below.
      x.translate((w - advance * k) / 2, h / 2 + 0.334 * size);
      x.scale(k, k);
      x.fill(new Path2D(outline));
      const { data } = x.getImageData(0, 0, c.width, c.height),
        on = (i) => data[i * 4 + 3] > 127,
        full = [],
        edge = [];
      for (let y = 1; y < c.height - 1; y++)
        for (let X = 1; X < c.width - 1; X++) {
          const i = y * c.width + X;
          if (!on(i)) continue;
          full.push(X / q, y / q);
          if (!on(i - 1) || !on(i + 1) || !on(i - c.width) || !on(i + c.width))
            edge.push(X / q, y / q);
        }
      const drawing = { full, edge, step: 1 / q };
      figures.set(id, drawing);
      return drawing;
    }

    function set(i, x, y, z, size, c, a) {
      place[i * 4] = x;
      place[i * 4 + 1] = y;
      place[i * 4 + 2] = z;
      place[i * 4 + 3] = size;
      for (let j = 0; j < 3; j++) paint[i * 4 + j] = clamp(c[j]) * 255;
      paint[i * 4 + 3] = a * 255;
    }

    // The same drawing in the same place is made once, then recalled.
    const made = new Map();
    const recall = (id, i) => {
      const kept = made.get(id);
      if (!kept) return false;
      place.set(kept[0], i * 4);
      paint.set(kept[1], i * 4);
      return true;
    };
    const keep = (id, from, end) =>
      made.set(id, [
        place.slice(from * 4, end * 4),
        paint.slice(from * 4, end * 4),
      ]);
    let wrote = ""; // Her day as last written: sliding along it only changes the hour.
    const tone = [0, 0, 0],
      spot = [0, 0];
    /** That point of her colours (0 to 1), as toneAt in tones.ts. */
    function between(m, grain) {
      const glint = (colour.dark ? 0.4 : 0.08) * Math.sin(Math.PI * m);
      for (let j = 0; j < 3; j++)
        tone[j] =
          mix(mix(tones.main[j], tones.other[j], m), tones.ink[j], glint) +
          grain;
      return tone;
    }
    function plain(c, grain) {
      for (let j = 0; j < 3; j++) tone[j] = c[j] + grain;
      return tone;
    }

    function write(f) {
      const o = gl.canvas.getBoundingClientRect(),
        root = f.root,
        seat = (el) => {
          const b = el.getBoundingClientRect();
          return {
            x: b.left - o.left,
            y: b.top - o.top,
            w: b.width,
            h: b.height,
          };
        },
        parts = [...root.querySelectorAll("[data-figure]")],
        ring = root.querySelector("[data-ring]"),
        band = ring ?? root.querySelector("[data-band]"),
        // On a dial the hour is already said: every grain is her day.
        H = parts.length ? Math.floor(N * HOUR) : 0;
      if (!band) return;
      const B = seat(band),
        type = parts[0] ? parseFloat(getComputedStyle(parts[0]).fontSize) : 0,
        drawn = parts.map((el) => {
          const b = seat(el);
          return {
            b,
            text: el.textContent,
            s: figure(el.textContent, type, b.w, b.h),
          };
        }),
        x0 = drawn[0]?.b.x ?? 0,
        x1 = drawn.length ? drawn.at(-1).b.x + drawn.at(-1).b.w : 1,
        // A colon needs fewer grains; two figures always get the same number.
        share = drawn.map((_, i) =>
          drawn.length === 5 && i === 2 ? 0.05 : 0.2375,
        ),
        // An hour covers four fifths of a square of its type, whatever it says.
        size = clamp(Math.sqrt((0.8 * type * type) / H) * 2, 1.4, 9);
      const middle = drawn[0]?.b ?? B;
      origin = [f.w / 2, middle.y + middle.h / 2, 0];
      let i = 0;
      drawn.forEach(({ b, s, text }, n) => {
        const end =
          n === drawn.length - 1
            ? H
            : Math.min(H, i + Math.round(H * share[n]));
        const id = n + text,
          from = i;
        if (recall(id, i)) {
          i = end;
          return;
        }
        for (; i < end; i++) {
          const a = luck[i * 3],
            c = luck[i * 3 + 1],
            d = luck[i * 3 + 2],
            list = c < 0.26 && s.edge.length ? s.edge : s.full,
            k = Math.floor(a * (list.length / 2)) * 2,
            x = b.x + (list[k] ?? b.w / 2) + (d - 0.5) * s.step,
            y =
              b.y + (list[k + 1] ?? b.h / 2) + (((c * 7.3) % 1) - 0.5) * s.step,
            m = smooth(
              0.12,
              0.9,
              ((x - x0) / (x1 - x0)) * 0.8 +
                ((y - b.y) / b.h) * 0.25 +
                (d - 0.5) * 0.16,
            );
          set(
            i,
            x - origin[0],
            y - origin[1],
            (d - 0.5) * 16,
            size * (0.75 + 0.5 * a),
            between(m, (d - 0.5) * 0.12),
            1,
          );
        }
        keep(id, from, end);
      });

      // Her day: a thin stream, thick where someone is booked.
      const { visits, now, at } = day,
        // Her day runs along a line, or round the dial: `u` along it, `v` across.
        scale = ring ? B.w / DIAL.box : 1,
        reach = ring ? DIAL.radius * scale * DIAL.sweep : B.w,
        thick = ring ? DIAL.band * scale : B.h * 0.5,
        mid = B.y + B.h / 2,
        lay = (u, v) => {
          if (!ring) {
            spot[0] = B.x + u - origin[0];
            spot[1] = mid + v - origin[1];
            return;
          }
          const angle = (u / reach - 0.5) * DIAL.sweep,
            r = DIAL.radius * scale - v;
          spot[0] = B.x + B.w / 2 + r * Math.sin(angle) - origin[0];
          spot[1] = mid - r * Math.cos(angle) - origin[1];
        },
        spans = visits.map((v) => ({
          ...v,
          w: Math.max(6, (v.b - v.a) * reach - 3),
        })),
        long = spans.reduce((s, v) => s + v.w / v.lanes, 0),
        flow = Math.floor((N - H) * (long ? 0.12 : 1)),
        body = clamp(
          Math.sqrt((long * thick) / (N - H - flow || 1)) * 2,
          1.2,
          5,
        );
      // The one she slides to, not just the hour it is.
      const looked = spans.map((v) => at !== now && at >= v.a && at < v.b),
        whole = JSON.stringify([visits, now]),
        same = wrote === whole;
      if (!same) made.clear();
      wrote = whole;
      for (const [n, v] of spans.entries()) {
        const running = v.state === "now",
          held = running || looked[n],
          tall = (thick / v.lanes) * (held ? 1.3 : 1),
          y = (v.lane - (v.lanes - 1) / 2) * (thick / v.lanes) * 1.08,
          r = Math.min(tall / 2, v.w / 2),
          end = Math.min(
            N - flow,
            i + Math.round(((N - H - flow) * (v.w / v.lanes)) / long),
          ),
          id = `visit ${n} ${looked[n]}`,
          from = i;
        if (recall(id, i)) {
          i = end;
          continue;
        }
        for (; i < end; i++) {
          const a = luck[i * 3],
            c = luck[i * 3 + 1],
            d = luck[i * 3 + 2],
            u = a * v.w,
            // The ends are round.
            e = Math.max(r - u, u - (v.w - r), 0),
            half = tall / 2 - r + Math.sqrt(Math.max(r * r - e * e, 0)),
            t = v.a + u / reach,
            past = v.state === "done" || (running && t < now),
            grain = (d - 0.5) * 0.14;
          lay(v.a * reach + 1.5 + u, y + (c * 2 - 1) * half);
          set(
            i,
            spot[0],
            spot[1],
            (d - 0.5) * (held ? 46 : 22),
            body * (0.7 + 0.6 * d) * (held ? 1.12 : 1),
            running
              ? plain(tones.loud, grain)
              : looked[n]
                ? plain(tones.ink, grain)
                : between(clamp(t), grain),
            past && !held ? (running ? 0.5 : 0.34) : 1,
          );
        }
        keep(id, from, end);
      }
      for (; !same && i < N; i++) {
        const a = luck[i * 3],
          c = luck[i * 3 + 1],
          d = luck[i * 3 + 2];
        lay(a * reach, (c + d - 1) * (3 + 5 * Math.sin(a * 21) ** 2));
        set(
          i,
          spot[0],
          spot[1],
          (d - 0.5) * 30,
          1.7,
          tones.ink,
          // On the dial the visits stay pure: the stream only joins them.
          ring && spans.some((v) => a >= v.a && a < v.b)
            ? 0
            : a < now
              ? 0.22
              : 0.6,
        );
      }
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.bindTexture(gl.TEXTURE_2D, P);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA32F,
        side,
        side,
        0,
        gl.RGBA,
        gl.FLOAT,
        place,
      );
      gl.bindTexture(gl.TEXTURE_2D, C);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        side,
        side,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        paint,
      );
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      said = JSON.stringify(day);
    }

    let lean = 0;
    return {
      ground: colour.clear ? [0, 0, 0, 0] : [...rgb(colour.field), 1],
      measure(f) {
        figures.clear();
        made.clear();
        wrote = "";
        if (day) write(f);
      },
      moment(what, data, f) {
        if (what !== "day") return;
        if (
          day &&
          data.visits.filter((v) => v.state === "done").length >
            day.visits.filter((v) => v.state === "done").length
        ) {
          burst = 0.5; // someone just left: the day breathes out
          grip = 0.1;
        }
        day = data;
        if (JSON.stringify(day) !== said) write(f);
      },
      step(f) {
        if (!said) return;
        grip = Math.min(1, grip + f.dt * 0.9);
        const over = f.hand.x > -900 && !f.hand.down ? f.hand.x / f.w - 0.5 : 0;
        lean = f.still
          ? 0
          : mix(
              lean,
              clamp(f.tilt[0] * 0.5 + over, -1, 1) * 0.05,
              1 - Math.exp(-f.dt * 4),
            );
        // Straight to its place: without motion, or on coming back to her day.
        const straight = f.still || settled;
        settled = false;
        swarm.move(
          {
            A: P,
            B: P,
            at: origin,
            to: origin,
            spin: [
              Math.cos(lean),
              0,
              -Math.sin(lean),
              0,
              1,
              0,
              Math.sin(lean),
              0,
              Math.cos(lean),
            ],
            spin2: FLAT,
            k: 0,
            t: f.t,
            res: [f.w, f.h],
            side,
            roll: 0,
            pull: 105,
            drag: 11,
            flow: f.still ? 0 : 5,
            turn: 0,
            tide: 0,
            burst: f.still ? 0 : burst,
            grip: straight ? 1 : grip,
            hand: [
              f.hand.x,
              f.hand.y,
              f.still ? 0 : f.hand.near * (f.hand.down ? 0.9 : 0.6),
              f.hand.down ? 70 : 54,
            ],
          },
          N,
          straight ? 0.03 : f.dt,
          straight ? 40 : 1,
        );
        burst = 0;
      },
      draw(f) {
        if (!said) return;
        swarm.show(
          {
            A: P,
            B: P,
            cola: C,
            colb: C,
            at: origin,
            to: origin,
            k: 0,
            t: f.t,
            res: [f.w, f.h],
            side,
            dpr: f.dpr,
            fat: 1,
            dim: 0.96,
            glow: colour.dark ? 1 : 0,
            solid: [0, 0],
            faith: [0, 0],
            stamp: C,
            veil: colour.clear ? 1 : 0,
            round_: 1,
            turn2: 0,
          },
          N,
          colour.clear,
        );
      },
      free() {
        swarm.free();
        gl.deleteTexture(P);
        gl.deleteTexture(C);
      },
    };
  },
};
export default journee;
