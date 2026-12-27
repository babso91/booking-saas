// The sign on the door: a rigid plate hung on one nail by two cords, solved
// with position constraints (Verlet), so it can swing, be pulled, lose a cord
// and get it back without a single scripted movement. Pixels and seconds.

type Point = { x: number; y: number; px: number; py: number; fixed?: boolean };
type Link = { a: Point; b: Point; rest: number };

const STEP = 1 / 120;
const GRAVITY = 2600;
const DRAG = 0.991;
const ROPE = 7;

export type Hanging = ReturnType<typeof hang>;

export function hang(box: {
  nail: { x: number; y: number };
  width: number;
  height: number;
  /** From the nail down to the top of the plate. */
  drop: number;
}) {
  const { nail, width, height, drop } = box;
  const point = (x: number, y: number, fixed = false): Point => ({
    x,
    y,
    px: x,
    py: y,
    fixed,
  });
  const top = nail.y + drop;
  // Top left, top right, bottom right, bottom left.
  const plate: [Point, Point, Point, Point] = [
    point(nail.x - width / 2, top),
    point(nail.x + width / 2, top),
    point(nail.x + width / 2, top + height),
    point(nail.x - width / 2, top + height),
  ];
  const links: Link[] = [];
  const link = (a: Point, b: Point) => {
    const made = { a, b, rest: Math.hypot(a.x - b.x, a.y - b.y) };
    links.push(made);
    return made;
  };
  for (let i = 0; i < 4; i += 1)
    for (let j = i + 1; j < 4; j += 1) link(plate[i]!, plate[j]!);

  const pin = point(nail.x, nail.y, true);
  const cord = (corner: Point) => {
    const rope = [pin];
    for (let i = 1; i <= ROPE; i += 1)
      rope.push(
        point(
          nail.x + ((corner.x - nail.x) * i) / ROPE,
          nail.y + ((corner.y - nail.y) * i) / ROPE,
        ),
      );
    for (let i = 1; i <= ROPE; i += 1) link(rope[i - 1]!, rope[i]!);
    return rope;
  };
  const cords = [cord(plate[0]), cord(plate[1])] as const;
  link(cords[0][ROPE]!, plate[0]);
  const knot = link(cords[1][ROPE]!, plate[1]);
  // Cords do not stretch, whatever the plate weighs on them.
  const tethers = [plate[0], plate[1]].map((b) => ({
    b,
    rest: Math.hypot(b.x - nail.x, b.y - nail.y),
  }));
  const heavy = new Set<Point>(plate);
  const moving = [...plate, ...cords[0].slice(1), ...cords[1].slice(1)];

  let left = 0;
  let loose = false;
  let hand: { u: number; v: number; x: number; y: number } | null = null;

  const grip = (u: number, v: number): [number, number, number, number] => [
    (1 - u) * (1 - v),
    u * (1 - v),
    u * v,
    (1 - u) * v,
  ];

  function step() {
    for (const p of moving) {
      const vx = (p.x - p.px) * DRAG;
      const vy = (p.y - p.py) * DRAG;
      p.px = p.x;
      p.py = p.y;
      p.x += vx;
      p.y += vy + GRAVITY * (heavy.has(p) ? 1 : 0.3) * STEP * STEP;
    }
    // A cord being hung again is reeled in, never teleported.
    if (!loose) knot.rest = Math.max(0, knot.rest - 900 * STEP);
    for (let round = 0; round < 24; round += 1) {
      if (hand) {
        const weights = grip(hand.u, hand.v);
        let x = 0;
        let y = 0;
        let sum = 0;
        plate.forEach((p, i) => {
          x += p.x * weights[i]!;
          y += p.y * weights[i]!;
          sum += weights[i]! ** 2;
        });
        plate.forEach((p, i) => {
          p.x += ((hand!.x - x) * weights[i]! * 0.06) / sum;
          p.y += ((hand!.y - y) * weights[i]! * 0.06) / sum;
        });
      }
      for (const l of links) {
        if (loose && l === knot) continue;
        const dx = l.b.x - l.a.x;
        const dy = l.b.y - l.a.y;
        const far = Math.hypot(dx, dy) || 1e-6;
        // The knot only pulls: slack while it is reeled in.
        if (l === knot && far < l.rest) continue;
        const share = l.a.fixed ? 1 : 0.5;
        const off = (far - l.rest) / far;
        if (!l.a.fixed) {
          l.a.x += dx * off * share;
          l.a.y += dy * off * share;
        }
        l.b.x -= dx * off * share;
        l.b.y -= dy * off * share;
      }
      tethers.forEach(({ b, rest }, side) => {
        if (side === 1 && (loose || knot.rest > 0)) return;
        const far = Math.hypot(b.x - nail.x, b.y - nail.y);
        if (far <= rest) return;
        b.x = nail.x + ((b.x - nail.x) * rest) / far;
        b.y = nail.y + ((b.y - nail.y) * rest) / far;
      });
    }
  }

  return {
    cords,
    /** Moves by the time elapsed; true while something still moves. */
    advance(seconds: number) {
      left += Math.min(seconds, 0.05);
      while (left >= STEP) {
        step();
        left -= STEP;
      }
      return (
        Boolean(hand) ||
        (!loose && knot.rest > 0) ||
        moving.some((p) => Math.hypot(p.x - p.px, p.y - p.py) > 0.012)
      );
    },
    pose() {
      const [a, b, c, d] = plate;
      return {
        x: (a.x + b.x + c.x + d.x) / 4,
        y: (a.y + b.y + c.y + d.y) / 4,
        angle: Math.atan2(b.y - a.y, b.x - a.x),
      };
    },
    /** A push, in pixels a second, on the bottom of the plate. */
    push(x: number, y = 0) {
      for (const p of [plate[2], plate[3]]) {
        p.px -= x * STEP;
        p.py -= y * STEP;
      }
    },
    unhook() {
      loose = true;
    },
    rehang() {
      if (!loose) return;
      loose = false;
      const { a, b } = knot;
      knot.rest = Math.hypot(a.x - b.x, a.y - b.y);
    },
    get loose() {
      return loose;
    },
    /** Held at a point of the plate (0–1 each way), or let go. */
    hold(at: typeof hand) {
      if (!at) {
        hand = null;
        return;
      }
      // Kept within the cords' reach and under the nail: pulled further or
      // over the top, the plate would fold on itself.
      const reach = drop + height;
      const dx = at.x - nail.x;
      const dy = Math.max(at.y - nail.y, drop * 0.6);
      const far = Math.max(1, Math.hypot(dx, dy) / reach);
      hand = { ...at, x: nail.x + dx / far, y: nail.y + dy / far };
    },
  };
}
