const svgNS = "http://www.w3.org/2000/svg";
const turn = 2 * Math.PI;

export type InkOrigin = { x: number; y: number };
type Point = readonly [number, number];

export function inkOriginOf(control: Element): InkOrigin {
  const box = control.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

function pair(x: number, y: number) {
  return `${Math.round(x)},${Math.round(y)}`;
}

function droplet(
  [x, y]: Point,
  angle: number,
  width: number,
  height: number,
  shear: number,
) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const point = (along: number, across: number) =>
    pair(x + cos * across - sin * along, y + sin * across + cos * along);
  return [
    `M${point(-width, 0)}`,
    `C${point(-width / 2, -height - shear)} ${point(width * 0.68, -height / 2)} ${point(width, shear)}`,
    `C${point(width * 0.48, height)} ${point(-width / 3, height / 2)} ${point(-width, 0)}Z`,
  ].join("");
}

// Different sizes and gaps so the ink pulls into fine threads and drops.
const eddies = [
  [0.04, 16, 8],
  [0.105, 34, 4],
  [0.168, 13, 10],
  [0.27, 35, 8],
  [0.38, 28, 5],
  [0.445, 40, 9],
  [0.52, 17, 5],
  [0.65, 30, 9],
  [0.725, 44, 6],
  [0.83, 23, 8],
  [0.94, 12, 6],
] as const;

function inkPath(origin: InkOrigin, reach: number, unit: number, time: number) {
  if (time === 0) return "";
  const progress = time * time * (3 - 2 * time);
  const ripple = Math.min(1, progress * 7, (1 - progress) * 7);
  const radius = reach * progress;
  function edge(angle: number, offset = 0): Point {
    const phase = angle + 0.16 * Math.sin(angle * 3 - time * 5);
    const r =
      radius +
      offset +
      unit *
        ripple *
        (44 * Math.sin(phase * 3 + time * 3) +
          28 * Math.sin(phase * 7 - time * 7) +
          15 * Math.sin(phase * 13 + time * 10) +
          7 * Math.sin(phase * 27 - time * 15));
    return [
      origin.x + Math.cos(angle) * Math.max(0, r),
      origin.y + Math.sin(angle) * Math.max(0, r),
    ];
  }

  const segments = 112;
  const last = edge((-1 * turn) / segments);
  const first = edge(0);
  let previous = first;
  let path = `M${pair((last[0] + first[0]) / 2, (last[1] + first[1]) / 2)}`;
  for (let i = 1; i <= segments; i++) {
    const next = edge((i * turn) / segments);
    const middle = pair(
      (previous[0] + next[0]) / 2,
      (previous[1] + next[1]) / 2,
    );
    path += `Q${pair(...previous)} ${middle}`;
    previous = next;
  }
  path += "Z";

  for (const [section, length, height] of eddies) {
    const rhythm = section * turn + time * 8;
    const angle = section * turn + 0.05 * Math.sin(rhythm);
    const swell = 0.74 + 0.26 * Math.sin(rhythm * 1.2);
    const width = length * unit * swell * ripple;
    const spread = height * unit * ripple;
    const shear = 8 * unit * Math.sin(rhythm) * ripple;
    path += droplet(
      edge(angle, -length * unit * ripple),
      angle,
      width,
      spread,
      shear,
    );
    path += droplet(
      edge(angle + 0.035, (length + 12) * unit * ripple),
      angle,
      width * 0.38,
      spread * 0.64,
      -shear,
    );
    if (length > 30) {
      path += droplet(
        edge(angle - 0.035, -(length + 12) * unit * ripple),
        angle,
        width * 0.72,
        ripple * unit * 2,
        shear * 0.5,
      );
    }
  }
  return path;
}

export function createInkMask(from: InkOrigin) {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const origin = {
    x: Math.max(0, Math.min(width, from.x)),
    y: Math.max(0, Math.min(height, from.y)),
  };
  const shortSide = Math.min(width, height);
  const reach =
    Math.hypot(
      Math.max(origin.x, width - origin.x),
      Math.max(origin.y, height - origin.y),
    ) +
    shortSide * 0.16;
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.setAttribute("aria-hidden", "true");
  svg.style.position = "fixed";
  svg.style.pointerEvents = "none";

  const mask = document.createElementNS(svgNS, "mask");
  mask.id = "hg-theme-ink";
  mask.setAttribute("maskUnits", "objectBoundingBox");
  mask.setAttribute("maskContentUnits", "objectBoundingBox");
  mask.setAttribute("x", "0");
  mask.setAttribute("y", "0");
  mask.setAttribute("width", "1");
  mask.setAttribute("height", "1");

  const path = document.createElementNS(svgNS, "path");
  path.setAttribute("fill", "white");
  path.setAttribute("fill-rule", "evenodd");
  path.setAttribute("transform", `scale(${1 / width} ${1 / height})`);
  mask.append(path);
  svg.append(mask);
  document.body.append(svg);

  const unit = Math.min(1.12, shortSide / 650);
  return {
    draw: (time: number) =>
      path.setAttribute("d", inkPath(origin, reach, unit, time)),
    remove: () => svg.remove(),
  };
}
