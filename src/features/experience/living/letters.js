// Her name as a shape: a stack of words fitted to the page, and the distance
// from every point to the edge of the letters, so matter can rise or sink there.

/** `l`: a lettering (sites/living.ts), its face resolved on the page. */
export const fontOf = (l, size) => `${l.weight} ${size}px ${l.family}`;

/** Splits a name in lines and sizes each to fill the width, like type set in a poster. */
export function stack(name, l, w, room, most = 8) {
  const pen = document.createElement("canvas").getContext("2d"),
    lines = [],
    all = (l.upper ? name.toUpperCase() : name).trim().split(/\s+/);
  // In a long name a small word leans on the next one, or it would end up the biggest.
  for (const word of all) {
    const last = lines.at(-1);
    if (
      last &&
      ((last + " " + word).length <= most ||
        (all.length > 3 && last.length < 4))
    )
      lines[lines.length - 1] += " " + word;
    else lines.push(word);
  }
  pen.font = fontOf(l, 200);
  pen.letterSpacing = `${l.track * 200}px`;
  const read = lines.map((text) => {
    const m = pen.measureText(text);
    return {
      text,
      left: m.actualBoundingBoxLeft / 200,
      width: (m.actualBoundingBoxLeft + m.actualBoundingBoxRight) / 200,
      up: m.actualBoundingBoxAscent / 200,
      down: Math.max(0, m.actualBoundingBoxDescent) / 200,
    };
  });
  const gap = 0.13,
    tall = Math.min(room, w * 0.62),
    sized = read.map((r) => ({
      ...r,
      size: Math.min(w / r.width, tall / (r.up + r.down)),
    }));
  const height = (k) =>
      sized.reduce((s, r) => s + (r.up + r.down + gap) * r.size * k, 0) -
      gap * sized.at(-1).size * k,
    k = Math.min(1, room / height(1));
  let y = 0;
  const out = sized.map((r) => {
    const size = r.size * k,
      line = {
        text: r.text,
        size,
        x: r.left * size,
        base: y + r.up * size,
        w: r.width * size,
        h: (r.up + r.down) * size,
        y,
      };
    y += (r.up + r.down + gap) * size;
    return line;
  });
  return {
    lines: out,
    w: Math.max(...out.map((r) => r.w)),
    h: y - gap * out.at(-1).size,
  };
}

/** Signed distance in page pixels (inside > 0) and its direction, for a stack of lines. */
export function relief(kit, set, l, margin = 110) {
  const W = set.w + margin * 2,
    H = set.h + margin * 2,
    q = Math.min(2, Math.sqrt((W > 1000 ? 1300000 : 620000) / (W * H))),
    gw = Math.ceil(W * q),
    gh = Math.ceil(H * q),
    n = gw * gh;
  const c = document.createElement("canvas");
  c.width = gw;
  c.height = gh;
  const x = c.getContext("2d", { willReadFrequently: true });
  x.scale(q, q);
  x.fillStyle = "#fff";
  for (const r of set.lines) {
    x.font = fontOf(l, r.size);
    x.letterSpacing = `${l.track * r.size}px`;
    x.fillText(r.text, margin + r.x, margin + r.base);
  }
  const alpha = x.getImageData(0, 0, gw, gh).data,
    out = new Float64Array(n),
    inn = new Float64Array(n),
    FAR = 1e12;
  for (let i = 0; i < n; i++) {
    const a = alpha[i * 4 + 3] / 255,
      d = 0.5 - a;
    out[i] = a >= 1 ? 0 : a <= 0 ? FAR : Math.max(0, d) ** 2;
    inn[i] = a >= 1 ? FAR : a <= 0 ? 0 : Math.max(0, -d) ** 2;
  }
  spread(out, gw, gh);
  spread(inn, gw, gh);
  let deep = 0;
  const dist = new Float32Array(n),
    data = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    dist[i] = (Math.sqrt(inn[i]) - Math.sqrt(out[i])) / q;
    deep = Math.max(deep, dist[i]);
  }
  for (let i = 0; i < (W > 1000 ? 7 : 2); i++) soften(dist, gw, gh); // slanted edges come out in steps of a pixel: metal would show each one
  for (let y = 0; y < gh; y++)
    for (let X = 0; X < gw; X++) {
      const i = y * gw + X,
        a = X ? i - 1 : i,
        b = X < gw - 1 ? i + 1 : i,
        u = y ? i - gw : i,
        v = y < gh - 1 ? i + gw : i;
      data[i * 4] = dist[i];
      data[i * 4 + 1] = ((dist[b] - dist[a]) * q) / 2;
      data[i * 4 + 2] = ((dist[v] - dist[u]) * q) / 2;
      data[i * 4 + 3] = 1;
    }
  return {
    t: kit.data(kit.texture(), gw, gh, data),
    w: W,
    h: H,
    margin,
    deep,
    dist,
    gw,
    gh,
    q,
  };
}

/** The same letters as solid triangles, front at z = +1 and sides back to z = -1:
 *  x, y (page pixels, y down), z, outward x and y (0, 0 on the front). */
export function solid({ dist, gw, gh, q, margin }, cell = 2) {
  const out = [],
    step = Math.max(1, Math.round(cell * q)),
    at = (x, y) => dist[Math.min(gh - 1, y) * gw + Math.min(gw - 1, x)],
    px = (v) => v / q - margin;
  for (let y = 0; y < gh - 1; y += step)
    for (let x = 0; x < gw - 1; x += step) {
      const c = [
          [x, y],
          [x + step, y],
          [x + step, y + step],
          [x, y + step],
        ],
        d = c.map(([a, b]) => at(a, b));
      if (d.every((v) => v <= 0)) continue;
      const ring = [],
        cut = [];
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        if (d[i] > 0) ring.push(c[i]);
        if (d[i] > 0 !== d[j] > 0) {
          const t = d[i] / (d[i] - d[j]),
            p = [
              c[i][0] + (c[j][0] - c[i][0]) * t,
              c[i][1] + (c[j][1] - c[i][1]) * t,
            ];
          ring.push(p);
          cut.push(p);
        }
      }
      for (let i = 1; i < ring.length - 1; i++)
        for (const p of [ring[0], ring[i], ring[i + 1]])
          out.push(px(p[0]), px(p[1]), 1, 0, 0);
      if (cut.length < 2) continue;
      const slope = (p) => {
        const X = Math.round(p[0]),
          Y = Math.round(p[1]),
          a = at(Math.max(0, X - 1), Y) - at(X + 1, Y),
          b = at(X, Math.max(0, Y - 1)) - at(X, Y + 1),
          l = Math.hypot(a, b) || 1;
        return [a / l, b / l];
      };
      for (let i = 0; i + 1 < cut.length; i += 2) {
        const [a, b] = [cut[i], cut[i + 1]],
          n = slope(a),
          m = slope(b),
          A = [px(a[0]), px(a[1])],
          B = [px(b[0]), px(b[1])];
        out.push(
          ...A,
          1,
          ...n,
          ...B,
          1,
          ...m,
          ...A,
          -1,
          ...n,
          ...A,
          -1,
          ...n,
          ...B,
          1,
          ...m,
          ...B,
          -1,
          ...m,
        );
      }
    }
  return new Float32Array(out);
}

/** Each point takes 1-4-6-4-1 of its neighbours, across then down. */
function soften(d, w, h) {
  const line = new Float32Array(Math.max(w, h) + 4);
  const run = (at, step, n) => {
    for (let i = 0; i < n; i++) line[i + 2] = d[at + i * step];
    line[0] = line[1] = line[2];
    line[n + 2] = line[n + 3] = line[n + 1];
    for (let i = 0; i < n; i++)
      d[at + i * step] =
        (line[i] +
          line[i + 4] +
          4 * (line[i + 1] + line[i + 3]) +
          6 * line[i + 2]) /
        16;
  };
  for (let y = 0; y < h; y++) run(y * w, 1, w);
  for (let x = 0; x < w; x++) run(x, w, h);
}

/** Exact squared distance to the nearest zero, rows then columns (Felzenszwalb). */
export function spread(grid, w, h) {
  const m = Math.max(w, h),
    f = new Float64Array(m),
    v = new Int32Array(m),
    z = new Float64Array(m + 1);
  const line = (at, step, n) => {
    for (let i = 0; i < n; i++) f[i] = grid[at + i * step];
    v[0] = 0;
    z[0] = -Infinity;
    z[1] = Infinity;
    for (let i = 1, k = 0; i < n; i++) {
      let s;
      do {
        const r = v[k];
        s = (f[i] - f[r] + i * i - r * r) / (i - r) / 2;
      } while (s <= z[k] && --k > -1);
      k++;
      v[k] = i;
      z[k] = s;
      z[k + 1] = Infinity;
    }
    for (let i = 0, k = 0; i < n; i++) {
      while (z[k + 1] < i) k++;
      const r = v[k];
      grid[at + i * step] = f[r] + (i - r) ** 2;
    }
  };
  for (let x = 0; x < w; x++) line(x, w, h);
  for (let y = 0; y < h; y++) line(y * w, 1, w);
}

/** The widest word of her name, in letters' height: what sets its size on the page. */
export function widest(name, l) {
  const pen = document.createElement("canvas").getContext("2d");
  pen.font = fontOf(l, 100);
  pen.letterSpacing = `${l.track * 100}px`;
  const words = (l.upper ? name.toUpperCase() : name).trim().split(/\s+/);
  return Math.max(...words.map((w) => pen.measureText(w).width)) / 100 + 0.06;
}
