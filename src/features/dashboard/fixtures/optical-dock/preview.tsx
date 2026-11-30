"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import styles from "./preview.module.css";

type Lens = { x: number; y: number; w: number; h: number; map: string };

// A neutral displacement in the centre. At the bevel the sample moves
// along the normal of the rounded capsule, bending the artwork behind it.
function capsuleMap(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const pixels = ctx.createImageData(w, h);
  const radius = h / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x + 0.5 - Math.max(radius, Math.min(w - radius, x + 0.5));
      const dy = y + 0.5 - radius;
      const distance = Math.hypot(dx, dy);
      const depth = radius - distance;
      const bevel = Math.max(0, 1 - Math.max(0, depth) / 12);
      const offset = 4 + 117 * bevel * bevel;
      const index = (y * w + x) * 4;
      pixels.data[index] = 128 + (offset * dx) / Math.max(1, distance);
      pixels.data[index + 1] = 128 + (offset * dy) / Math.max(1, distance);
      pixels.data[index + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return canvas.toDataURL();
}

export function OpticalDockPreview({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const strip = useRef<SVGSVGElement>(null);
  const [lens, setLens] = useState<Lens | null>(null);
  const [optical, setOptical] = useState(true);
  const [offset, setOffset] = useState(0);
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const scene = id + "-scene",
    grid = id + "-grid",
    clip = id + "-clip",
    filter = id + "-lens";

  useEffect(() => {
    const dock = root.current?.querySelector("nav.glass-studio-dock");
    const svg = strip.current;
    if (!dock || !svg || typeof SVGFEDisplacementMapElement === "undefined")
      return;
    const reduced = matchMedia(
      "(prefers-reduced-transparency: reduce), (forced-colors: active)",
    );
    const measure = () => {
      if (reduced.matches) {
        setLens(null);
        return;
      }
      const box = dock.getBoundingClientRect(),
        band = svg.getBoundingClientRect();
      const w = Math.round(box.width),
        h = Math.round(box.height);
      if (w < h || h < 1) return;
      const map = capsuleMap(w, h);
      setLens(
        map
          ? { x: box.left - band.left, y: box.top - band.top, w, h, map }
          : null,
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(dock);
    observer.observe(svg);
    reduced.addEventListener("change", measure);
    return () => {
      observer.disconnect();
      reduced.removeEventListener("change", measure);
    };
  }, []);

  return (
    <div ref={root} className={styles.preview} data-lens={Boolean(lens)}>
      {children}
      <svg
        ref={strip}
        className={styles.band}
        aria-hidden="true"
        width="100%"
        height="88"
      >
        <defs>
          <pattern
            id={grid}
            width="51"
            height="51"
            patternUnits="userSpaceOnUse"
            patternTransform={`translate(${offset} 0) rotate(-22)`}
          >
            <rect width="51" height="51" fill="#202333" />
            <path
              d="M0 0V51 M17 0V51 M34 0V51"
              stroke="#778399"
              strokeWidth="2"
            />
            <path d="M0 0H51" stroke="#b2b9c5" strokeWidth="2" />
          </pattern>
          <rect id={scene} width="100%" height="100%" fill={`url(#${grid})`} />
          {lens && (
            <>
              <clipPath id={clip}>
                <rect
                  x={lens.x}
                  y={lens.y}
                  width={lens.w}
                  height={lens.h}
                  rx={lens.h / 2}
                />
              </clipPath>
              <filter id={filter + "-blur"}>
                <feGaussianBlur stdDeviation="3" />
              </filter>
              <filter
                id={filter}
                filterUnits="userSpaceOnUse"
                primitiveUnits="userSpaceOnUse"
                x={lens.x - 18}
                y={lens.y - 18}
                width={lens.w + 36}
                height={lens.h + 36}
                colorInterpolationFilters="sRGB"
              >
                <feImage
                  href={lens.map}
                  x={lens.x}
                  y={lens.y}
                  width={lens.w}
                  height={lens.h}
                  result="normal"
                />
                <feDisplacementMap
                  in="SourceGraphic"
                  in2="normal"
                  scale="30"
                  xChannelSelector="R"
                  yChannelSelector="G"
                />
              </filter>
            </>
          )}
        </defs>
        <use href={`#${scene}`} />
        {lens && (
          <g clipPath={`url(#${clip})`}>
            <use
              href={`#${scene}`}
              filter={`url(#${optical ? filter : filter + "-blur"})`}
            />
          </g>
        )}
      </svg>
      {lens && (
        <div className={styles.controls}>
          <button aria-pressed={!optical} onClick={() => setOptical(false)}>
            Flou
          </button>
          <button aria-pressed={optical} onClick={() => setOptical(true)}>
            Réfraction
          </button>
          <label>
            Motif
            <input
              type="range"
              min="0"
              max="51"
              value={offset}
              onChange={(e) => setOffset(Number(e.target.value))}
            />
          </label>
        </div>
      )}
    </div>
  );
}
