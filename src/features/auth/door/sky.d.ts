export type Shape = { w?: number; h?: number; drop(): void };

/** The hole, its ring of light and the lake under it. Pixels of the page. */
export type SkyLook = {
  x: number;
  y: number;
  r: number;
  horizon: number;
  /** The light of the ring. */
  lum: number;
  /** How far space is torn inside the hole, 0–1. */
  rift: number;
  /** Which tear it is: each number cracks its own way. */
  tear: number;
  /** The wave it sends through the light, 0 to 1 (gone). */
  shock: number;
  /** The scarlet stretch of the ring, clockwise from the top, 0–1. */
  seg: [number, number];
  /** What the lake gives back of the grains. */
  refl: number;
  dawn: number;
};

export type Sky = {
  shapes: {
    word(
      text: string,
      w: number,
      h: number,
      more?: { red?: number; one?: boolean },
    ): Shape;
    cutout(image: HTMLImageElement, w: number): Shape;
    disc(r: number): Shape;
  };
  resize(): void;
  free(): void;
  readonly size: [number, number];
  burst(force?: number): void;
  point(x: number, y: number, down: boolean): void;
  frame(
    seconds: number,
    now: {
      A: Shape;
      B: Shape;
      k: number;
      at: [number, number, number];
      to: [number, number, number];
      spin: number;
      spin2: number;
      scale: number;
      scale2: number;
      dim: number;
      sky: SkyLook;
    },
  ): void;
};

export function createNuee(
  canvas: HTMLCanvasElement,
  options?: { still?: boolean },
): Sky | null;
