/** What the way in looks like now; places in CSS pixels. */
export type WarpLook = {
  t: number;
  res: [number, number];
  center: [number, number];
  lean: [number, number];
  /** The hole we look through; nothing is drawn outside it. */
  radius: number;
  /** 0–1: how clearly the other side is seen. */
  clear: number;
  /** 0–1: how much the light is stretched. */
  fast: number;
  /** How far we have come. */
  way: number;
  /** The size of the galaxy ahead. */
  wide: number;
  /** 0–1: the light at the end. */
  lit: number;
  /** The radius of the opening on the next page. */
  exit: number;
  /** 0–1: the light left in our eyes as we come out. */
  spill: number;
};

export function createWarp(
  canvas: HTMLCanvasElement,
): { draw(look: WarpLook): void; free(): void } | null;
