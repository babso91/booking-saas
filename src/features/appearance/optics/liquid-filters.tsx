"use client";

const lenses = {
  panel: {
    width: 192,
    height: 132,
    radius: 19,
    bevel: 17,
    horizontal: 0.55,
    displacement: 0.13,
  },
  control: {
    width: 144,
    height: 48,
    radius: 24,
    bevel: 13,
    horizontal: 0.44,
    displacement: 0.17,
  },
  dial: {
    width: 144,
    height: 144,
    radius: 72,
    bevel: 28,
    horizontal: 1,
    displacement: 0.19,
  },
} as const;
type Shape = keyof typeof lenses;
const maps = new Map<Shape, string>();

// Red and green encode the inward-facing normal of a rounded bevel. Colour
// and text are never inputs to this map. All three shapes share the same optics.
// On a wide panel the same normal moves farther horizontally. Limit that axis.
function normalMap(shape: Shape) {
  const cached = maps.get(shape);
  if (cached) return cached;
  const { width: w, height: h, radius: r, bevel, horizontal } = lenses[shape];
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  if (typeof CanvasRenderingContext2D === "undefined") return "";
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return "";
  const image = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const px = x + 0.5,
        py = y + 0.5;
      const dx = px - Math.max(r, Math.min(w - r, px)),
        dy = py - Math.max(r, Math.min(h - r, py));
      const distance = Math.hypot(dx, dy);
      const depth = Math.max(0, r - distance);
      const slope = Math.max(0, 1 - depth / bevel);
      const bend = (124 * slope * (2 - slope)) / Math.max(1, distance);
      const i = (y * w + x) * 4;
      image.data[i] = 128 - dx * bend * horizontal;
      image.data[i + 1] = 128 - dy * bend;
      image.data[i + 3] = 255;
    }
  ctx.putImageData(image, 0, 0);
  const url = canvas.toDataURL();
  maps.set(shape, url);
  return url;
}

function mapRef(shape: Shape) {
  return (node: SVGFEImageElement | null) => {
    if (!node) return;
    const map = normalMap(shape);
    if (map) node.setAttribute("href", map);
  };
}
const refs = {
  panel: mapRef("panel"),
  control: mapRef("control"),
  dial: mapRef("dial"),
};

export function LiquidFilters() {
  return (
    <svg
      width="0"
      height="0"
      aria-hidden="true"
      focusable="false"
      className="pointer-events-none absolute overflow-hidden"
    >
      <defs>
        {(Object.keys(lenses) as Shape[]).map((shape) => (
          <filter
            key={shape}
            id={"hg-liquid-" + shape}
            filterUnits="objectBoundingBox"
            primitiveUnits="objectBoundingBox"
            x="0"
            y="0"
            width="1"
            height="1"
            colorInterpolationFilters="sRGB"
          >
            <feImage
              ref={refs[shape]}
              x="0"
              y="0"
              width="1"
              height="1"
              preserveAspectRatio="none"
              result="normals"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="normals"
              scale={lenses[shape].displacement}
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        ))}
      </defs>
    </svg>
  );
}
