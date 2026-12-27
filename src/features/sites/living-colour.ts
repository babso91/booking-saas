import { contrast, luminance } from "./contrast";

// Any colour stays readable. Shared with the matter (experience/living).

const clamp = (value: number) => Math.min(1, Math.max(0, value));

export const rgb01 = (colour: string) =>
  [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16) / 255) as [
    number,
    number,
    number,
  ];

export const hex = (channels: readonly number[]) =>
  `#${channels
    .map((value) =>
      Math.round(clamp(value) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

export function blend(from: string, to: string, amount: number) {
  const target = rgb01(to);
  return hex(
    rgb01(from).map((value, at) => value + (target[at]! - value) * amount),
  );
}

/** The same colour, pushed towards `to` until it reads on `ground`. */
export function readable(
  colour: string,
  ground: string,
  ratio = 4.5,
  to = luminance(ground) > 0.18 ? "#000000" : "#ffffff",
) {
  for (let step = 0; step <= 25; step += 1) {
    const tone = blend(colour, to, step / 25);
    if (contrast(tone, ground) >= ratio) return tone;
  }
  return to;
}

/** Black or white, with a breath of the ground when there is room for it. */
export function textOn(ground: string) {
  const pure =
    contrast("#ffffff", ground) > contrast("#000000", ground)
      ? "#ffffff"
      : "#000000";
  const soft = blend(pure, ground, 0.06);
  return contrast(soft, ground) >= 5.5 ? soft : pure;
}

/** Her colour turned to another part of the wheel: what answers it. */
export function turned(tint: string) {
  const [r, g, b] = rgb01(tint);
  return hex([b * 0.55 + g * 0.45, r * 0.35 + b * 0.65, g * 0.5 + r * 0.5]);
}
