// An animated GIF, drawn and written in the browser. Pictures far apart in
// weight come out of the same card, so a point only changes when the eye can
// see it: what stays costs nothing, and the light leaves no trail.

export type Picture = Uint8ClampedArray; // RGBA

const BAYER = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36,
  14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41,
  51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23,
  61, 29, 53, 21,
];

/** At most `most` colours for these pictures: a box of colours cut in halves. */
export function paletteOf(pictures: Picture[], most: number): number[][] {
  const bins = new Map<number, [r: number, g: number, b: number, n: number]>();
  for (const p of pictures)
    for (let i = 0; i < p.length; i += 4) {
      const key =
        ((p[i]! >> 3) << 10) | ((p[i + 1]! >> 3) << 5) | (p[i + 2]! >> 3);
      const bin = bins.get(key);
      if (bin) {
        bin[0] += p[i]!;
        bin[1] += p[i + 1]!;
        bin[2] += p[i + 2]!;
        bin[3] += 1;
      } else bins.set(key, [p[i]!, p[i + 1]!, p[i + 2]!, 1]);
    }
  type Colour = { c: number[]; n: number };
  const measure = (list: Colour[]) => {
    const spans = [0, 1, 2].map((k) => {
      let [low, high] = [255, 0];
      for (const { c } of list) {
        low = Math.min(low, c[k]!);
        high = Math.max(high, c[k]!);
      }
      return high - low;
    });
    const span = Math.max(...spans);
    const n = list.reduce((sum, one) => sum + one.n, 0);
    return { list, n, axis: spans.indexOf(span), worth: span * Math.sqrt(n) };
  };
  const boxes = [
    measure(
      [...bins.values()].map(([r, g, b, n]) => ({
        c: [r / n, g / n, b / n],
        n,
      })),
    ),
  ];
  while (boxes.length < most) {
    boxes.sort((a, b) => b.worth - a.worth);
    const box = boxes[0]!;
    if (box.list.length < 2 || !box.worth) break;
    const sorted = box.list.sort((a, b) => a.c[box.axis]! - b.c[box.axis]!);
    let [at, seen] = [0, 0];
    while (at < sorted.length - 1 && seen < box.n / 2) seen += sorted[at++]!.n;
    boxes.splice(0, 1, measure(sorted.slice(0, at)), measure(sorted.slice(at)));
  }
  return boxes.map(({ list, n }) =>
    [0, 1, 2].map((k) =>
      Math.round(list.reduce((sum, one) => sum + one.c[k]! * one.n, 0) / n),
    ),
  );
}

/** Every point's colour in the palette; a light, still weave hides the steps. */
function indexer(palette: number[][], width: number) {
  const known = new Int16Array(1 << 15).fill(-1);
  return (p: Picture, at: number) => {
    const i = at / 4;
    const weave =
      (BAYER[(((i / width) | 0) & 7) * 8 + ((i % width) & 7)]! / 63 - 0.5) * 9;
    const [r, g, b] = [0, 1, 2].map((k) =>
      Math.max(0, Math.min(255, p[at + k]! + weave)),
    ) as [number, number, number];
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    if (known[key]! < 0) {
      let best = Infinity;
      palette.forEach((c, k) => {
        const far = (c[0]! - r) ** 2 + (c[1]! - g) ** 2 + (c[2]! - b) ** 2;
        if (far < best) {
          best = far;
          known[key] = k;
        }
      });
    }
    return known[key]!;
  };
}

/**
 * GIF's own compression (LZW), in blocks of 255 bytes. A colour of `near` is
 * taken for a point, and written in `points`, where it makes a longer run.
 */
export function lzw(
  points: Uint8Array,
  bits: number,
  near: number[][] = [],
): number[] {
  const out: number[] = [bits];
  let block: number[] = [];
  let [held, count] = [0, 0];
  const clear = 1 << bits;
  let [size, next] = [bits + 1, clear + 2];
  let known = new Map<number, number>();
  const flush = () => {
    if (block.length) out.push(block.length, ...block);
    block = [];
  };
  const write = (code: number) => {
    held |= code << count;
    count += size;
    while (count >= 8) {
      block.push(held & 255);
      if (block.length === 255) flush();
      held >>>= 8;
      count -= 8;
    }
  };
  write(clear);
  let prefix = points[0]!;
  for (let i = 1; i < points.length; i++) {
    const point = points[i]!;
    const key = (prefix << 8) | point;
    let code = known.get(key);
    for (const other of near[point] ?? []) {
      if (code !== undefined) break;
      code = known.get((prefix << 8) | other);
      if (code !== undefined) points[i] = other;
    }
    if (code !== undefined) {
      prefix = code;
      continue;
    }
    write(prefix);
    prefix = point;
    if (next === 4096) {
      write(clear);
      known = new Map();
      [size, next] = [bits + 1, clear + 2];
      continue;
    }
    known.set(key, next);
    if (next === 1 << size) size += 1;
    next += 1;
  }
  write(prefix);
  write(clear + 1);
  if (count) block.push(held & 255);
  flush();
  out.push(0);
  return out;
}

const word = (n: number) => [n & 255, n >> 8];
const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

/** `delays` in hundredths of a second; it loops for ever. */
export async function encodeGif(
  pictures: Picture[],
  {
    width,
    height,
    delays,
    threshold,
    rest = () => Promise.resolve(),
  }: {
    width: number;
    height: number;
    delays: number[];
    /** How far a point must move, out of 255, to be drawn again. */
    threshold: number;
    /** Between two pictures: the screen stays alive. */
    rest?: () => Promise<unknown>;
  },
): Promise<Uint8Array<ArrayBuffer>> {
  const BITS = 7;
  const CLEAR = 127; // the last colour: « as before »
  const some = pictures.filter(
    (_, i) => i % Math.max(1, Math.ceil(pictures.length / 6)) === 0,
  );
  const palette = paletteOf(some, CLEAR);
  const index = indexer(palette, width);
  /** For each colour, those the eye takes for it while the light passes. */
  const near = palette.map((a) =>
    palette
      .map((b, k) => ({ k, far: Math.hypot(...a.map((v, i) => v - b[i]!)) }))
      .filter(({ far }) => far > 0 && far <= 16)
      .sort((x, y) => x.far - y.far)
      .map(({ k }) => k),
  );
  const bytes: number[][] = [
    [...ascii("GIF89a"), ...word(width), ...word(height), 0x80 | (BITS - 1)],
    [0, 0],
    Array.from({ length: CLEAR + 1 }, (_, i) => palette[i] ?? [0, 0, 0]).flat(),
    [0x21, 0xff, 11, ...ascii("NETSCAPE2.0"), 3, 1, 0, 0, 0],
  ];
  const first = pictures[0]!;
  const shown = new Uint8ClampedArray(first);
  /** The colours really on screen, close ones included. */
  const held = new Uint8Array(width * height);
  const far = (a: Picture, b: Picture, i: number) =>
    Math.abs(a[i]! - b[i]!) > threshold ||
    Math.abs(a[i + 1]! - b[i + 1]!) > threshold ||
    Math.abs(a[i + 2]! - b[i + 2]!) > threshold;
  for (const [n, picture] of pictures.entries()) {
    await rest();
    const last = n === pictures.length - 1;
    const points = new Uint8Array(width * height).fill(CLEAR);
    let [left, right, top, bottom] = [width, -1, height, -1];
    for (let i = 0, at = 0; i < points.length; i++, at += 4) {
      if (n) {
        // Back at rest: the very first picture, or the light would leave a trail.
        const to = far(picture, first, at)
          ? far(picture, shown, at)
            ? picture
            : shown
          : first;
        if (
          !last &&
          to[at] === shown[at] &&
          to[at + 1] === shown[at + 1] &&
          to[at + 2] === shown[at + 2]
        )
          continue;
        for (let k = 0; k < 3; k++) shown[at + k] = to[at + k]!;
      }
      const point = index(shown, at);
      // The last one puts every colour back: the loop starts without a jump.
      if (n && last && point === held[i]) continue;
      points[i] = point;
      const [x, y] = [i % width, (i / width) | 0];
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    if (right < 0) [left, right, top, bottom] = [0, 0, 0, 0];
    const [w, h] = [right - left + 1, bottom - top + 1];
    const cut = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const from = (top + y) * width + left;
      cut.set(points.subarray(from, from + w), y * w);
    }
    bytes.push(
      [0x21, 0xf9, 4, (1 << 2) | 1, ...word(delays[n]!), CLEAR, 0],
      [0x2c, ...word(left), ...word(top), ...word(w), ...word(h), 0],
      lzw(cut, BITS, n && !last ? near : []),
    );
    for (let i = 0; i < cut.length; i++)
      if (cut[i] !== CLEAR)
        held[(top + ((i / w) | 0)) * width + left + (i % w)] = cut[i]!;
  }
  bytes.push([0x3b]);
  const whole = new Uint8Array(bytes.reduce((sum, b) => sum + b.length, 0));
  let at = 0;
  for (const part of bytes) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}
