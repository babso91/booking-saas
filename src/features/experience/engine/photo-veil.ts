import { useEffect, useState, type RefObject } from "react";

// Higani point 130: a veil behind a text set on a photo, no stronger than
// THAT photo needs THERE. It is read once, small, in the browser, where the
// text stands after cropping. Not read yet, or unreadable: the full veil,
// enough for any photo.

type RGB = [number, number, number];

const clamp = (value: number) => Math.min(255, Math.max(0, value));
const rgb = (color: string) =>
  [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16)) as RGB;
const over = (below: RGB, above: RGB, amount: number) =>
  below.map((v, at) => v + (above[at]! - v) * amount) as RGB;

// WCAG luminance, from a table: thousands of pixels are read at once.
const LINEAR = Float32Array.from({ length: 256 }, (_, value) => {
  const part = value / 255;
  return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
});
const light = ([r, g, b]: RGB) =>
  0.2126 * LINEAR[Math.round(r)]! +
  0.7152 * LINEAR[Math.round(g)]! +
  0.0722 * LINEAR[Math.round(b)]!;
const ratio = (a: number, b: number) =>
  (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** A filter's steps, read once. */
const read = new Map<string, [string, number][]>();
function steps(filter: string) {
  let found = read.get(filter);
  if (!found) {
    found = [...filter.matchAll(/([a-z]+)\(([\d.]+)\)/g)].map(
      ([, name, value]) => [name!, Number(value)],
    );
    read.set(filter, found);
  }
  return found;
}

/** A pixel through a grade's CSS filter (tokens.ts, `grades`), in order. */
export function graded(pixel: RGB, filter: string): RGB {
  if (filter === "none") return pixel;
  let [r, g, b] = pixel;
  const mix = (rows: number[][], amount: number) => {
    const apply = (row: number[], own: number) =>
      own + (row[0]! * r + row[1]! * g + row[2]! * b - own) * amount;
    [r, g, b] = [apply(rows[0]!, r), apply(rows[1]!, g), apply(rows[2]!, b)];
  };
  const luma = [0.2126, 0.7152, 0.0722];
  for (const [name, amount] of steps(filter)) {
    if (name === "grayscale") mix([luma, luma, luma], amount);
    else if (name === "saturate") mix([luma, luma, luma], 1 - amount);
    else if (name === "sepia")
      mix(
        [
          [0.393, 0.769, 0.189],
          [0.349, 0.686, 0.168],
          [0.272, 0.534, 0.131],
        ],
        amount,
      );
    else if (name === "contrast")
      [r, g, b] = [r, g, b].map((v) => (v - 127.5) * amount + 127.5) as RGB;
    else if (name === "brightness")
      [r, g, b] = [r, g, b].map((v) => v * amount) as RGB;
    [r, g, b] = [clamp(r), clamp(g), clamp(b)];
  }
  return [r, g, b];
}

/** What stands behind one text, and what it needs. */
export type Zone = { pixels: RGB[]; need: number; invert?: boolean };

/** Room for what is not computed here (grain, washes, scaling). */
const MARGIN = 1.12;
/** A few stray pixels do not darken a whole photo. */
const ALLOWED = 0.02;

/** Pixels kept of each zone. */
const SAMPLE = 900;

/** The least of `veil` for every zone's text to read, at most `full`. */
export function leastVeil(
  zones: Zone[],
  text: string,
  veil: string,
  full: number,
) {
  const ink = light(rgb(text));
  const cover = rgb(veil);
  for (let strength = 0; strength < full; strength += 0.03)
    if (
      zones.every(({ pixels, need, invert }) => {
        let missed = 0;
        for (const pixel of pixels) {
          const behind = over(pixel, cover, strength);
          // White in `mix-blend-mode: difference` is its inverse.
          const above = invert ? light(behind.map((v) => 255 - v) as RGB) : ink;
          if (ratio(above, light(behind)) < need * MARGIN) missed += 1;
        }
        return missed <= pixels.length * ALLOWED;
      })
    )
      return strength;
  return full;
}

const WIDE = 96;

/** The photo as it is cropped in its box (object-fit: cover), small. */
async function cropped(image: HTMLImageElement, box: DOMRect) {
  const high = Math.max(1, Math.round((WIDE * box.height) / box.width));
  const { naturalWidth: w, naturalHeight: h } = image;
  const scale = Math.max(box.width / w, box.height / h);
  const [wide, tall] = [box.width / scale, box.height / scale];
  const [x = 50, y = 50] = getComputedStyle(image)
    .objectPosition.split(" ")
    .map(parseFloat);
  // Resized off the main thread.
  const bitmap = await createImageBitmap(
    image,
    ((w - wide) * x) / 100,
    ((h - tall) * y) / 100,
    wide,
    tall,
    { resizeWidth: WIDE, resizeHeight: high },
  );
  const canvas = document.createElement("canvas");
  canvas.width = WIDE;
  canvas.height = high;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context?.drawImage(bitmap, 0, 0);
  bitmap.close();
  // Another site's photo without its leave: throws, and the full veil stays.
  return context && { data: context.getImageData(0, 0, WIDE, high).data, high };
}

/**
 * The strength of a veil over the photo of `box` for the texts of `root`
 * marked `data-on-photo="<ratio needed>"` (`data-invert`: set in difference).
 */
export function usePhotoVeil({
  root,
  box,
  photo,
  text,
  veil,
  full,
  filter,
  under,
  rise = 0,
}: {
  root: RefObject<HTMLElement | null>;
  box: RefObject<HTMLElement | null>;
  /** Its id and framing: read again when they change. */
  photo: string;
  text: string;
  veil: string;
  full: number;
  filter: string;
  /** What already covers the photo at this height (0 to 1). */
  under?: (y: number) => { color: string; amount: number };
  /** How far above its place a text travels on scroll (share of its height). */
  rise?: number;
}) {
  const [read, setRead] = useState<{ key: string; strength: number } | null>(
    null,
  );
  const key = `${photo}:${text}:${veil}:${filter}`;

  useEffect(() => {
    const scene = root.current;
    const frame = box.current;
    const image = frame?.querySelector("img");
    if (!scene || !frame || !image) return;
    let waiting = 0;
    let alive = true;

    const measure = async () => {
      if (!image.complete || !image.naturalWidth) return;
      try {
        const place = frame.getBoundingClientRect();
        if (!place.width || !place.height) return;
        const crop = await cropped(image, place);
        if (!crop || !alive) return;
        const started = performance.now();
        const zones = [
          ...scene.querySelectorAll<HTMLElement>("[data-on-photo]"),
        ].map((node): Zone => {
          const at = node.getBoundingClientRect();
          const share = (value: number, size: number) =>
            Math.min(size, Math.max(0, Math.round(value * size)));
          const top = (at.top - rise * at.height - place.top) / place.height;
          const x0 = share((at.left - place.left) / place.width, WIDE);
          const x1 = share((at.right - place.left) / place.width, WIDE);
          const y0 = share(top, crop.high);
          const y1 = share((at.bottom - place.top) / place.height, crop.high);
          const pixels: RGB[] = [];
          // Enough of a zone to know it, however large it is.
          const step = Math.max(
            1,
            Math.floor(Math.sqrt(((y1 - y0) * (x1 - x0)) / SAMPLE)),
          );
          for (let y = y0; y < y1; y += step)
            for (let x = x0; x < x1; x += step) {
              const i = (y * WIDE + x) * 4;
              const pixel = graded(
                [crop.data[i]!, crop.data[i + 1]!, crop.data[i + 2]!],
                filter,
              );
              const shade = under?.(y / crop.high);
              pixels.push(
                shade ? over(pixel, rgb(shade.color), shade.amount) : pixel,
              );
            }
          return {
            pixels,
            need: Number(node.dataset.onPhoto),
            invert: node.dataset.invert !== undefined,
          };
        });
        setRead({ key, strength: leastVeil(zones, text, veil, full) });
        performance.measure("photo-veil", {
          start: started,
          end: performance.now(),
        });
      } catch {
        if (alive) setRead(null);
      }
    };
    // Together, once the layout is settled.
    const soon = () => {
      cancelAnimationFrame(waiting);
      waiting = requestAnimationFrame(() => {
        void image.decode().then(
          () => alive && void measure(),
          () => alive && setRead(null),
        );
      });
    };
    const resized = new ResizeObserver(soon);
    resized.observe(frame);
    resized.observe(scene);
    image.addEventListener("load", soon);
    // Her texts' entrance is over.
    const settled = window.setTimeout(soon, 2600);
    soon();
    return () => {
      alive = false;
      cancelAnimationFrame(waiting);
      window.clearTimeout(settled);
      resized.disconnect();
      image.removeEventListener("load", soon);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `under` is fixed per scene
  }, [key, root, box, text, veil, full, filter, rise]);

  return read?.key === key ? read.strength : full;
}
