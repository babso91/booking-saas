import { contrast, mix, type Trio } from "./print";

// Her logo, read on her own device before anything is sent.

const MOST = 900; // px, its longest side

export type ReadLogo = {
  /** Its ground taken off; null: it had no plain one. */
  cut: HTMLCanvasElement | null;
  whole: HTMLCanvasElement;
  /** Two sets of colours drawn from it, light then dark. */
  colours: [Trio, Trio];
};

/** Throws when the file is not an image this device can read. */
export async function readLogo(file: File): Promise<ReadLogo> {
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    const w = image.naturalWidth || 800;
    const h = image.naturalHeight || 800;
    const k = Math.min(1, MOST / Math.max(w, h));
    const size = {
      width: Math.max(1, Math.round(w * k)),
      height: Math.max(1, Math.round(h * k)),
    };
    const whole = Object.assign(document.createElement("canvas"), size);
    whole.getContext("2d")!.drawImage(image, 0, 0, size.width, size.height);
    return separate(whole);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function separate(whole: HTMLCanvasElement): ReadLogo {
  const { width: w, height: h } = whole;
  const cut = Object.assign(document.createElement("canvas"), {
    width: w,
    height: h,
  });
  const ctx = cut.getContext("2d")!;
  ctx.drawImage(whole, 0, 0);
  const data = ctx.getImageData(0, 0, w, h);
  const p = data.data;
  // A plain ground: its four corners say the same colour.
  const corners = [0, (w - 1) * 4, (h - 1) * w * 4, (w * h - 1) * 4].map((i) =>
    Array.from(p.subarray(i, i + 4)),
  );
  const ground = corners[0]!;
  const away = (i: number) =>
    Math.hypot(
      p[i]! - ground[0]!,
      p[i + 1]! - ground[1]!,
      p[i + 2]! - ground[2]!,
    );
  const plain = corners.every(
    (one) =>
      one[3]! > 250 &&
      Math.hypot(...[0, 1, 2].map((i) => one[i]! - ground[i]!)) < 18,
  );
  if (plain)
    for (let i = 0; i < p.length; i += 4)
      p[i + 3]! *= Math.min(1, Math.max(0, (away(i) - 22) / 60));
  ctx.putImageData(data, 0, 0);
  return { cut: plain ? cut : null, whole, colours: coloursOf(p) };
}

/** Its two main colours, the greys last, as a light card and a dark one. */
export function coloursOf(p: Uint8ClampedArray): [Trio, Trio] {
  const bins = new Map<string, [number, number, number, number]>();
  // One pixel in seven is enough to know them.
  for (let i = 0; i < p.length; i += 4 * 7) {
    if (p[i + 3]! <= 200) continue;
    const c = [p[i]!, p[i + 1]!, p[i + 2]!] as const;
    const key = c.map((v) => v >> 5).join();
    const bin = bins.get(key) ?? [0, 0, 0, 0];
    const vivid = 0.15 + (Math.max(...c) - Math.min(...c)) / 255;
    c.forEach((v, q) => (bin[q]! += v * vivid));
    bin[3] += vivid;
    bins.set(key, bin);
  }
  const sorted = [...bins.values()]
    .sort((a, b) => b[3] - a[3])
    .map((bin) => [0, 1, 2].map((q) => Math.round(bin[q]! / bin[3])));
  const first = sorted[0] ?? [40, 40, 40];
  const second = sorted.find(
    (c) => Math.hypot(...c.map((v, i) => v - first[i]!)) > 110,
  );
  const hex = (c: number[]) =>
    "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
  const a = hex(first);
  const b = second
    ? hex(second)
    : mix(a, contrast(a, "#ffffff") > 4 ? "#ffffff" : "#000000", 0.55);
  return [
    [mix(a, "#ffffff", 0.86), a, b],
    [mix(a, "#08060a", 0.72), mix(a, "#ffffff", 0.25), mix(b, "#ffffff", 0.3)],
  ];
}

/** What is sent: its transparency kept. */
export const logoFile = (canvas: HTMLCanvasElement) =>
  new Promise<File>((done, failed) =>
    canvas.toBlob(
      (blob) =>
        blob
          ? done(new File([blob], "logo.png", { type: "image/png" }))
          : failed(new Error("logo")),
      "image/png",
    ),
  );
