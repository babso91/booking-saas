import { textOn, hex, rgb01 } from "./living-colour";

// The sky of an hour, as colours: what the page of Horizon is painted with,
// and what its landscape is lit by (experience/living/worlds/horizon).

type Colour = number[];

const clamp = (value: number, low = 0, high = 1) =>
  Math.min(high, Math.max(low, value));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, value: number) => {
  const t = clamp((value - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const light = (colour: string): Colour =>
  rgb01(colour).map((value) => value ** 2.2);
export const lerp3 = (a: Colour, b: Colour, t: number): Colour =>
  a.map((value, at) => mix(value, b[at]!, t));

/** Hour, then the top, the middle and the horizon of its sky. */
const KEYS = (
  [
    [0, "#050817", "#0b1433", "#1c2850"],
    [4.6, "#080d24", "#1a2350", "#3b3a6c"],
    [6.2, "#26336e", "#8a6aa0", "#ff9f7d"],
    [7.6, "#3f7fcb", "#b4cfe6", "#ffcf96"],
    [10, "#1f6fd0", "#6fb3ee", "#ffeacb"],
    [14.5, "#1b68cc", "#6db0ee", "#d9f0f2"],
    [17.4, "#3a6cb0", "#c9b79c", "#ffca80"],
    [19.2, "#2b2c68", "#c0506a", "#ff8a35"],
    [20.4, "#151a45", "#5b3268", "#d65a4e"],
    [21.6, "#080c22", "#1b1f49", "#41305f"],
    [24, "#050817", "#0b1433", "#1c2850"],
  ] as const
).map(([hour, top, middle, low]) => ({
  hour,
  top: light(top),
  middle: light(middle),
  low: light(low),
}));

/** `wide`: half the angle the page sees; `eclipse`: a covered sun. */
export function skyAt(
  hour: number,
  tint: string,
  wide: number,
  eclipse: boolean,
) {
  const h = ((hour % 24) + 24) % 24;
  const at = Math.max(0, KEYS.findIndex((key, n) => n && key.hour >= h) - 1);
  const [a, b] = [KEYS[at]!, KEYS[at + 1]!];
  const t = smooth(a.hour, b.hour, h);
  const own = light(tint);
  const peak = Math.max(...own, 0.05);
  const pure = own.map((value) => value / peak);
  const day = h > 5.7 && h < 20.5;
  const u = day ? (h - 5.7) / 14.8 : (h + (h < 12 ? 24 : 0) - 20.5) / 9.2;
  const arc = Math.sin(Math.PI * u);
  const up = eclipse ? 0.2 + 0.16 * arc : day ? 0.95 * arc ** 1.4 : 0.36 * arc;
  const az = mix(-0.66, 0.66, u) * wide * (eclipse ? 0.4 : 1);
  const shown = eclipse ? 1 : smooth(0, 0.07, up);
  const night = 1 - smooth(5.2, 7, h) + smooth(19.4, 21.4, h);
  // Low, it stands behind the name; high, it passes over our shoulder and lights the front.
  const back = 1 - smooth(0.2, 0.52, up) * 1.7;
  const S = [
    Math.sin(az) * Math.cos(up) +
      (day && !eclipse ? (u - 0.42) * 2.4 * smooth(0.2, 0.55, up) : 0),
    Math.sin(up),
    -Math.cos(az) * Math.cos(up) * back,
  ];
  const length = Math.hypot(...S);
  const low = 1 - smooth(0.05, 0.5, up);
  const tone = (colour: Colour, k: number) =>
    lerp3(
      colour,
      pure.map((value) => value * Math.max(...colour)),
      k,
    );
  const dim = eclipse ? 0.16 : 1;
  return {
    hour: h,
    night: clamp(eclipse ? Math.max(night, 0.7) : night),
    S: S.map((value) => value / length),
    low,
    sun: (day
      ? lerp3([1.5, 1.38, 1.2], [1.75, 0.78, 0.3], low)
      : [0.26, 0.33, 0.5]
    ).map((value) => value * shown * (eclipse ? 0.45 : 1)),
    top: tone(lerp3(a.top, b.top, t), 0.07).map((value) => value * dim),
    mid: tone(lerp3(a.middle, b.middle, t), 0.05 + 0.17 * low).map(
      (value) => value * dim,
    ),
    low3: tone(lerp3(a.low, b.low, t), 0.08 + 0.2 * low).map(
      (value) => value * (eclipse ? 0.5 : 1),
    ),
  };
}

export const srgbHex = (colour: Colour) =>
  hex(colour.map((value) => clamp(value) ** (1 / 2.2)));

/** The page at that hour: the haze of its sky, and the text that reads on it. */
export function skyColours(hour: number, tint: string, eclipse: boolean) {
  const { low3, mid } = skyAt(hour, tint, 0.2, eclipse);
  const field = srgbHex(lerp3(low3, mid, 0.55));
  return { field, ink: textOn(field) };
}
