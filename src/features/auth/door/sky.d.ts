export type Shape = { w?: number; h?: number; drop(): void };

/** The hole, its ring of light and the lake under it. Pixels of the page. */
export type SkyLook = {
  x: number;
  y: number;
  r: number;
  horizon: number;
  /** The light of the ring. */
  lum: number;
  /** 1: open. Towards 0 the hole narrows, like a door pushed to. */
  squash: number;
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
