/** What a living universe (worlds/*.js) is dressed with. */
export type Look = {
  /** Her name, as the matter writes it. */
  name: string;
  /** Her sign: her own text, else her logo, else her initial. */
  sign: { text?: string; image?: HTMLImageElement };
  /** Drawn in place at once: she has seen it come already. */
  settled?: boolean;
  /** Every option of her universe, chosen (sites/living.ts). */
  pick: Record<string, string>;
  colour: {
    field: string;
    ink: string;
    loud: string;
    main: string;
    other: string;
    dark: boolean;
    deep?: { field: string; ink: string };
    paper?: { field: string; ink: string };
    matter?: Record<string, string>;
  };
  face: {
    family: string;
    weight: number;
    upper: boolean;
    track: number;
    lead: number;
    scale: number;
  };
};

/** Where a booking is: the matter may write its day, then its hour. */
export type BookingPlace = { step: string; day?: Date; hour?: string };

export type LivingDay = {
  /** Now, and the hour she looks at. */
  now: number;
  at: number;
  /** What the figures say: they are read on the page. */
  hour: string;
  visits: {
    a: number;
    b: number;
    lane: number;
    lanes: number;
    state: "done" | "now" | "upcoming";
  }[];
};

export type World = { make: unknown };

export type LivingEngine = {
  use(world: World, look: Look): void;
  measure(): void;
  /** Frees everything it holds; its canvas cannot be used again. */
  destroy(): void;
  cover(on: boolean): void;
  moment(name: "choose", chosen: { day?: string; hour?: string }): void;
  moment(name: "booked"): void;
  /** Her day, on her dashboard: every visit and both hours from 0 to 1 along it. */
  moment(name: "day", day: LivingDay): void;
  /** Untouched for that long, it stops drawing until something happens: for a page open all day. */
  rest(seconds: number): void;
  /** For checks: lets seconds go by at once. */
  advance(seconds: number, pace?: number): void;
  /** `y`: where the booking's content stops, in the window. */
  room(y: number, pick: BookingPlace | null): void;
};

export function createEngine(
  canvas: HTMLCanvasElement,
  page: HTMLElement,
): LivingEngine;
