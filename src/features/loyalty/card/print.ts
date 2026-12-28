import type { LoyaltyCardLook } from "./schemas";

// What is printed on a card, from what the pro chose. Each side has two
// canvases: the colour, and the relief map (red: hot foil, green: height,
// 128 = flat, blue: glossy ink). The motif of the front is a layer of its
// own, so that it can float inside the material.
export const W = 1024,
  H = 1536,
  BLEED = 1.2;
/** The card upright; an email carries it lying down (H × W). */
export type Size = readonly [w: number, h: number];
const UPRIGHT: Size = [W, H];

type Pick2<K extends keyof LoyaltyCardLook> = NonNullable<LoyaltyCardLook[K]>;
type Shape = LoyaltyCardLook["motif"];
export type Logo = HTMLImageElement | HTMLCanvasElement;
/** What her account adds to her choices: her words, and her logo once read. */
export type PrintedLook = Omit<LoyaltyCardLook, "name" | "letter" | "logo"> & {
  salon: string;
  letter: string;
  logo?: Logo | undefined;
};
/** All but its layout: an email's card has layouts of its own. */
export type Dressed = Omit<PrintedLook, "layout">;
/** Whose card it is, and where they stand. */
export type Holder = {
  client: string;
  balance: number;
  /** The cheapest first. */
  rewards: { name: string; cost: number }[];
  paused?: boolean;
};
type Ctx = CanvasRenderingContext2D;

export const metals: Record<Pick2<"metal">, string> = {
  or: "#e3b75e",
  argent: "#eceae6",
  cuivre: "#dc8c63",
  rose: "#eda9a6",
};
type Font = [number, string, number, number, string];
export const fonts: Record<LoyaltyCardLook["font"], Font> = {
  // [weight, family, tracking, body weight, body family]
  bodoni: [400, "'Bodoni Moda'", -0.04, 500, "'Inter Tight'"],
  news: [300, "Newsreader", -0.03, 500, "Figtree"],
  italique: [400, "'Instrument Serif Italic'", -0.02, 500, "Figtree"],
  shoulders: [900, "'Big Shoulders'", -0.015, 700, "Manrope"],
  marcellus: [400, "Marcellus", -0.01, 500, "Figtree"],
  jost: [500, "Jost", -0.03, 500, "Jost"],
  mono: [700, "'Space Mono'", -0.06, 700, "'Space Mono'"],
};
export const layouts: Record<LoyaltyCardLook["layout"], string> = {
  titre: "Grand titre",
  centre: "Arche",
  affiche: "Affiche",
  embleme: "Emblème",
  discret: "Discret",
};
export const patterns: Record<LoyaltyCardLook["pattern"], string> = {
  aucun: "Dans les points",
  seme: "Semé",
  toile: "Toile",
  geant: "Géant",
  pluie: "Pluie",
  couronne: "Couronne",
};
export const matters: Record<LoyaltyCardLook["matter"], string> = {
  papier: "Papier",
  laque: "Laque",
  resine: "Résine",
  nacre: "Nacre",
  holo: "Holographique",
  paillettes: "Paillettes",
  metal: "Métal brossé",
  velours: "Velours",
};
/** Two quiet colours, and a loud one used sparingly. */
export type Trio = [base: string, one: string, two: string];
export const harmonies = {
  Égyptien: ["#03203d", "#639cc5", "#eb2f33"],
  Flamant: ["#fac7e1", "#a5467c", "#004afd"],
  Sable: ["#f0e5db", "#474329", "#fc75b4"],
  Indigo: ["#070c29", "#efe7da", "#ff9e0d"],
  Dune: ["#2b1a12", "#ae6c37", "#1fc7c9"],
  Néon: ["#020306", "#7ce6fc", "#fc38be"],
  Olive: ["#dce2d4", "#3f5b48", "#d2795a"],
  Bordeaux: ["#4a0d1f", "#d98a9a", "#f2c14e"],
  Craie: ["#efece6", "#1a1918", "#ff3b1f"],
} satisfies Record<string, Trio>;

export type Model = Omit<LoyaltyCardLook, "v" | "name" | "letter" | "logo">;
// Starting points. They never carry a name: hers, her logo and her letters stay.
const model = (
  matter: Model["matter"],
  layout: Model["layout"],
  font: Model["font"],
  colours: readonly string[],
  motif: Shape,
  pattern: Model["pattern"],
  size: Model["size"],
  more?: Partial<Model>,
): Model => {
  const [base, one, two] = colours as Trio;
  return {
    matter,
    layout,
    font,
    base,
    one,
    two,
    edge: two,
    metal: null,
    gild: false,
    motif,
    pattern,
    size,
    ...more,
  };
};
export const models: Record<string, Model> = {
  Flamant: model(
    "resine",
    "centre",
    "news",
    harmonies.Flamant,
    "lettre",
    "seme",
    1,
  ),
  Monogramme: model(
    "velours",
    "embleme",
    "marcellus",
    ["#3b0a1c", "#7d2740", "#e3b75e"],
    "lettre",
    "toile",
    0,
    { metal: "or", gild: true },
  ),
  Vernis: model(
    "holo",
    "affiche",
    "shoulders",
    ["#c9ccd8", "#2333f5", "#0e0e10"],
    "perle",
    "aucun",
    1,
    { edge: "#2333f5" },
  ),
  Minuit: model(
    "resine",
    "discret",
    "jost",
    harmonies.Indigo,
    "etoile",
    "pluie",
    1,
    { metal: "or" },
  ),
  Herbier: model(
    "papier",
    "centre",
    "italique",
    harmonies.Olive,
    "feuille",
    "couronne",
    1,
  ),
  Encre: model(
    "papier",
    "titre",
    "bodoni",
    ["#111010", "#cfc9bf", "#ff3b1f"],
    "aucun",
    "seme",
    1,
    { metal: "argent" },
  ),
  Coquille: model(
    "nacre",
    "centre",
    "news",
    ["#eae5dc", "#c97a58", "#8fa183"],
    "aucun",
    "seme",
    1,
    { metal: "cuivre", edge: "#c97a58" },
  ),
  Bonbon: model(
    "paillettes",
    "affiche",
    "shoulders",
    ["#ff5fa8", "#ffe3ef", "#fff3b8"],
    "coeur",
    "aucun",
    1,
    { edge: "#c01563" },
  ),
  Acier: model(
    "metal",
    "titre",
    "mono",
    ["#8f979f", "#23272c", "#fc38be"],
    "eclair",
    "geant",
    1,
  ),
  Égyptien: model(
    "laque",
    "titre",
    "bodoni",
    harmonies["Égyptien"],
    "eclat",
    "toile",
    1,
  ),
};

const count = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, " ");
const unit = (n: number) => (Math.abs(n) > 1 ? "points" : "point");
type Standing = {
  balance: string;
  unit: string;
  share: number;
  line: string;
  short: [string, string];
};
export function standing({ balance, rewards, paused }: Holder): Standing {
  const won = rewards.findLast(({ cost }) => cost <= balance),
    next = rewards.find(({ cost }) => cost > balance);
  const full = !next || rewards.some(({ cost }) => cost === balance); // just reached
  const now = {
    balance: count(balance),
    unit: unit(balance),
    share: won && full ? 1 : next ? Math.max(0, balance / next.cost) : 0,
  };
  if (paused)
    return {
      ...now,
      line: "Programme en pause",
      short: ["Programme", "en pause"],
    };
  if (won && full)
    return {
      ...now,
      line: `«\u00a0${won.name}\u00a0» est à vous`,
      short: ["À vous", won.name],
    };
  if (next)
    return {
      ...now,
      line: `Encore ${count(next.cost - balance)} avant «\u00a0${next.name}\u00a0»`,
      short: [`Encore ${count(next.cost - balance)}`, next.name],
    };
  return { ...now, line: "", short: ["", ""] };
}

// --- colour ---------------------------------------------------------------
const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
export const mix = (a: string, b: string, t: number) =>
  "#" +
  rgb(a)
    .map((v, i) =>
      Math.round(v + (rgb(b)[i]! - v) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");
const luminance = (hex: string) =>
  rgb(hex)
    .map((v) =>
      (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
    )
    .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i]!, 0);
export const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [
    number,
    number,
  ];
  return (x + 0.05) / (y + 0.05);
};
/** `colour`, moved just enough to be read on `ground`. */
export function readable(colour: string, ground: string, ratio = 4.5) {
  const pole =
    contrast("#ffffff", ground) > contrast("#0b0b0b", ground)
      ? "#ffffff"
      : "#0b0b0b";
  for (let t = 0; t <= 1; t += 0.05) {
    const c = mix(colour, pole, t);
    if (contrast(c, ground) >= ratio) return c;
  }
  return pole;
}

export const FLAT = "rgb(0,128,0)",
  FOIL = "rgb(255,70,0)",
  PRESSED = "rgb(0,78,0)",
  INK = "rgb(0,152,255)",
  RAISED = "rgb(0,205,255)";

// --- motifs, drawn in a box of side 2 centred on 0 --------------------------
type Draw = (p: Path2D) => void;
const turnAbout =
  (n: number, draw: Draw): Draw =>
  (p) => {
    for (let i = 0; i < n; i++) {
      const q = new Path2D();
      draw(q);
      p.addPath(q, new DOMMatrix().rotate((i / n) * 360));
    }
  };
const shapes: Partial<Record<Shape, Draw>> = {
  fleur: turnAbout(5, (p) => {
    p.moveTo(0, -0.16);
    p.bezierCurveTo(-0.5, -0.42, -0.5, -0.98, -0.13, -0.98);
    p.quadraticCurveTo(-0.03, -0.97, 0, -0.84);
    p.quadraticCurveTo(0.03, -0.97, 0.13, -0.98);
    p.bezierCurveTo(0.5, -0.98, 0.5, -0.42, 0, -0.16);
  }),
  marguerite: turnAbout(12, (p) => {
    p.moveTo(0, -0.2);
    p.bezierCurveTo(-0.24, -0.45, -0.2, -1, 0, -1);
    p.bezierCurveTo(0.2, -1, 0.24, -0.45, 0, -0.2);
  }),
  feuille(p) {
    p.moveTo(0, 1);
    p.bezierCurveTo(-0.05, 0.75, -0.02, 0.62, -0.03, 0.55);
    p.bezierCurveTo(-0.72, 0.3, -0.62, -0.5, 0, -1);
    p.bezierCurveTo(0.62, -0.5, 0.72, 0.3, 0.03, 0.55);
    p.bezierCurveTo(0.05, 0.7, 0.05, 0.85, 0, 1);
  },
  papillon(p) {
    for (const k of [-1, 1]) {
      p.moveTo(0, -0.1);
      p.bezierCurveTo(k * 0.2, -0.75, k * 0.95, -1, k, -0.62);
      p.bezierCurveTo(k * 1.02, -0.2, k * 0.6, 0.08, k * 0.12, 0.06);
      p.bezierCurveTo(k * 0.7, 0.1, k * 0.86, 0.5, k * 0.6, 0.74);
      p.bezierCurveTo(k * 0.35, 0.92, k * 0.08, 0.5, 0, 0.16);
    }
    p.ellipse(0, 0.08, 0.06, 0.42, 0, 0, 7);
  },
  coeur(p) {
    p.moveTo(0, 0.9);
    p.bezierCurveTo(-1.5, -0.15, -0.75, -1.15, 0, -0.45);
    p.bezierCurveTo(0.75, -1.15, 1.5, -0.15, 0, 0.9);
  },
  etoile(p) {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * 2 * Math.PI - Math.PI / 2,
        r = i % 2 ? 0.42 : 1;
      p[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r);
    }
    p.closePath();
  },
  eclat(p) {
    p.moveTo(0, -1);
    p.quadraticCurveTo(0.12, -0.12, 1, 0);
    p.quadraticCurveTo(0.12, 0.12, 0, 1);
    p.quadraticCurveTo(-0.12, 0.12, -1, 0);
    p.quadraticCurveTo(-0.12, -0.12, 0, -1);
  },
  lune(p) {
    p.arc(0.1, 0, 0.95, 0.9, 2 * Math.PI - 0.9);
    p.arc(0.52, 0, 0.76, 2 * Math.PI - 1.38, 1.38, true);
    p.closePath();
  },
  goutte(p) {
    p.moveTo(0, -1);
    p.bezierCurveTo(0.25, -0.5, 0.68, -0.1, 0.68, 0.32);
    p.arc(0, 0.32, 0.68, 0, Math.PI);
    p.bezierCurveTo(-0.68, -0.1, -0.25, -0.5, 0, -1);
  },
  eclair(p) {
    p.moveTo(0.28, -1);
    p.lineTo(-0.58, 0.14);
    p.lineTo(-0.06, 0.14);
    p.lineTo(-0.28, 1);
    p.lineTo(0.58, -0.22);
    p.lineTo(0.06, -0.22);
    p.closePath();
  },
  vague(p) {
    p.moveTo(-1, 0.05);
    p.bezierCurveTo(-0.6, -0.75, -0.35, -0.75, 0, 0);
    p.bezierCurveTo(0.35, 0.6, 0.6, 0.6, 1, -0.1);
    p.bezierCurveTo(0.62, 1.05, 0.3, 1.05, -0.08, 0.34);
    p.bezierCurveTo(-0.4, -0.3, -0.62, -0.3, -1, 0.05);
  },
  perle(p) {
    p.arc(0, 0, 0.8, 0, 7);
  },
};
export const motifs: Record<Shape, string> = {
  aucun: "Sans motif",
  lettre: "Tes lettres",
  logo: "Ton logo",
  fleur: "Fleur",
  marguerite: "Marguerite",
  feuille: "Feuille",
  papillon: "Papillon",
  coeur: "Cœur",
  etoile: "Étoile",
  eclat: "Éclat",
  lune: "Lune",
  goutte: "Goutte",
  eclair: "Éclair",
  vague: "Vague",
  perle: "Perle",
};

export function glyph(
  ctx: Ctx,
  look: Dressed,
  x: number,
  y: number,
  r: number,
  turn = 0,
  outline = 0,
  id: Shape = look.motif,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  if (id === "logo" && look.logo) {
    const k = (2 * r) / Math.max(look.logo.width, look.logo.height);
    ctx.drawImage(
      look.logo,
      (-look.logo.width * k) / 2,
      (-look.logo.height * k) / 2,
      look.logo.width * k,
      look.logo.height * k,
    );
  } else if (id === "lettre") {
    const [weight, face] = fonts[look.font],
      word = look.letter || "·";
    ctx.font = `${look.font === "bodoni" ? 600 : look.font === "news" ? 500 : weight} ${r * 2.5}px ${face}`;
    ctx.textAlign = "left";
    // Centred on the ink itself, not on the letter's box.
    const box = ctx.measureText(word),
      wide = box.actualBoundingBoxLeft + box.actualBoundingBoxRight,
      tall = box.actualBoundingBoxAscent + box.actualBoundingBoxDescent;
    const k = Math.min(1.25, (r * 2.1) / Math.max(wide, tall));
    ctx.scale(k, k);
    const at = [
      box.actualBoundingBoxLeft - wide / 2,
      box.actualBoundingBoxAscent - tall / 2,
    ] as const;
    if (outline) {
      ctx.lineWidth = outline / k;
      ctx.strokeText(word, ...at);
    } else ctx.fillText(word, ...at);
  } else {
    const unit = new Path2D(),
      path = new Path2D();
    (shapes[id] ?? shapes.perle!)(unit);
    path.addPath(unit, new DOMMatrix([r, 0, 0, r, 0, 0]));
    if (outline) {
      ctx.lineWidth = outline;
      ctx.stroke(path);
    } else ctx.fill(path);
  }
  ctx.restore();
}
/** One motif alone: a button of the workshop, or a piece of the burst. */
export function drawMotif(
  canvas: HTMLCanvasElement,
  look: Dressed,
  id: Shape,
  colour: string,
  ground?: string,
) {
  const x = canvas.getContext("2d")!,
    half = canvas.width / 2;
  x.clearRect(0, 0, canvas.width, canvas.height);
  if (ground) {
    x.fillStyle = ground;
    x.fillRect(0, 0, canvas.width, canvas.height);
  }
  x.fillStyle = colour;
  glyph(x, look, half, half, half * (ground ? 0.56 : 0.9), 0, 0, id);
}

// --- arrangements -------------------------------------------------------------
const noise = (i: number, j: number, k = 0) => {
  const v = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453;
  return v - Math.floor(v);
};
/** Every piece: x, y, radius, turn, second colour?, other shape? */
type Piece = [
  x: number,
  y: number,
  r: number,
  turn: number,
  second?: boolean,
  shape?: Shape,
];
function scatter({ pattern, size, motif }: Dressed, [W, H]: Size): Piece[] {
  const out: Piece[] = [],
    left = -0.12 * W,
    right = 1.12 * W,
    top = -0.12 * H,
    bottom = 1.12 * H;
  if (pattern === "geant")
    return W < H
      ? [[W * 0.64, H * 0.47, [380, 520, 700][size]!, -0.12]]
      : [[W * 0.7, H * 0.52, [300, 420, 560][size]!, -0.12]];
  if (pattern === "couronne") {
    const r = [40, 56, 78][size]!,
      w = W - 72,
      h = H - 72,
      round = 90,
      length = 2 * (w + h),
      n = Math.round(length / (r * 1.55));
    for (let i = 0; i < n; i++) {
      const s = (i / n) * length;
      const [x, y, side]: [number, number, number] =
        s < w
          ? [36 + s, 36, 0]
          : s < w + h
            ? [36 + w, 36 + s - w, 1]
            : s < 2 * w + h
              ? [36 + 2 * w + h - s, 36 + h, 2]
              : [36, 36 + length - s, 3];
      const cx = Math.min(Math.max(x, 36 + round), 36 + w - round),
        cy = Math.min(Math.max(y, 36 + round), 36 + h - round),
        d = Math.hypot(x - cx, y - cy) || 1;
      const k = x !== cx && y !== cy ? round / d : 1; // the corners follow the card's own
      out.push([
        cx + (x - cx) * k,
        cy + (y - cy) * k,
        r * (0.8 + noise(i, 3) * 0.4),
        (side * Math.PI) / 2 +
          Math.PI / 2 +
          (i % 2 ? 0.75 : -0.75) +
          (noise(i, 1) - 0.5) * 0.5,
        i % 5 === 0,
      ]);
    }
    return out;
  }
  const step =
    pattern === "toile" ? [98, 132, 196][size]! : [122, 176, 270][size]!;
  for (let j = 0, y = top; y < bottom; j++, y += step * 0.86)
    for (
      let i = 0, x = left + (j % 2 ? step / 2 : 0);
      x < right;
      i++, x += step
    ) {
      if (pattern === "toile") {
        out.push(
          (i + (j >> 1)) % 2
            ? [
                x,
                y,
                step * 0.11,
                0,
                true,
                motif === "eclat" ? "perle" : "eclat",
              ]
            : [x, y, step * 0.33, 0, false],
        );
        continue;
      }
      const fall =
        pattern === "pluie" ? Math.max(0, 1 - (y - top) / (H * 1.05)) : 1;
      if (pattern === "pluie" && noise(i, j, 5) > 0.35 + fall * 0.65) continue;
      const grown = pattern === "pluie" ? 0.32 + fall * 0.95 : 1;
      out.push([
        x + (noise(i, j, 7) - 0.5) * step * 0.34,
        y + (noise(i, j, 8) - 0.5) * step * 0.3,
        step * 0.31 * grown * (0.68 + noise(i, j) * 0.62),
        (noise(i, j, 1) - 0.5) * 0.9,
        noise(i, j, 2) > 0.7,
      ]);
    }
  return out;
}

type Setting = {
  align?: "left" | "right" | "center";
  big?: boolean;
  fit?: number;
};
type Paint = (ctx: Ctx) => void;
type Box = [x: number, y: number, w: number, h: number];
export type Ink = ReturnType<typeof inks>;
export type Sheet = ReturnType<typeof face>;
export function face(look: Dressed, k: number, [W, H]: Size = UPRIGHT) {
  const make = (w = W, h = H) => {
    const x = Object.assign(document.createElement("canvas"), {
      width: Math.round(w * k),
      height: Math.round(h * k),
    }).getContext("2d")!;
    x.scale(k, k);
    return x;
  };
  const c = make(),
    m = make(),
    queue: [string, string, Paint][] = [],
    boxes: Box[] = [];
  c.fillStyle = look.base;
  c.fillRect(0, 0, W, H);
  m.fillStyle = FLAT;
  m.fillRect(0, 0, W, H);
  const put = (colour: string, relief: string, paint: Paint) => {
    for (const [ctx, style] of [
      [c, colour],
      [m, relief],
    ] as const) {
      ctx.save();
      ctx.fillStyle = ctx.strokeStyle = style;
      paint(ctx);
      ctx.restore();
    }
  };
  const [weight, display, track, bodyWeight, body] = fonts[look.font];
  const set = (ctx: Ctx, size: number, big: boolean) => {
    ctx.font = big
      ? `${weight} ${size}px ${display}`
      : `${bodyWeight} ${size}px ${body}`;
    if ("letterSpacing" in ctx)
      ctx.letterSpacing = `${big ? track * size : 0}px`;
  };
  const measure = (string: string, size: number, big: boolean) => {
    c.save();
    set(c, size, big);
    const t = c.measureText(string);
    c.restore();
    return {
      wide: t.width,
      up: t.actualBoundingBoxAscent,
      down: t.actualBoundingBoxDescent,
    };
  };
  const free = (x: number, y: number, pad: number) =>
    !boxes.some(
      ([bx, by, bw, bh]) =>
        x > bx - pad && x < bx + bw + pad && y > by - pad && y < by + bh + pad,
    );
  const s = {
    m,
    keep: (...box: Box) => boxes.push(box),
    add: (...op: [string, string, Paint]) => queue.push(op),
    /** The largest size, up to `top`, at which the words fit the room. */
    fit(
      string: string,
      top: number,
      wide: number,
      tall = Infinity,
      big = true,
    ): number {
      const t = measure(string, 100, big);
      return Math.min(
        top,
        (100 * wide) / t.wide,
        (100 * tall) / (t.up + t.down),
      );
    },
    text(
      string: string,
      x: number,
      y: number,
      size: number,
      colour: string,
      relief: string,
      { align = "left", big = true, fit = 0 }: Setting = {},
    ) {
      if (!string) return { size, wide: 0, up: 0, down: 0 };
      if (fit) size = s.fit(string, size, fit, Infinity, big);
      const { wide, up, down } = measure(string, size, big),
        left =
          align === "left" ? x : align === "right" ? x - wide : x - wide / 2;
      boxes.push([left, y - up, wide, up + down]);
      queue.push([
        colour,
        relief,
        (ctx) => {
          set(ctx, size, big);
          ctx.textAlign = "left";
          ctx.fillText(string, left, y);
        },
      ]);
      return { size, wide, up, down };
    },
    wide: (string: string, size: number) => measure(string, size, true).wide,
    /** Words centred on their own ink. */
    middle(
      string: string,
      x: number,
      y: number,
      size: number,
      ...rest: [string, string]
    ) {
      const { up, down } = measure(string, size, true);
      s.text(string, x, y + (up - down) / 2, size, ...rest, {
        align: "center",
      });
    },
    /** Words hung from their top edge; returns where they end. */
    hang(
      string: string,
      x: number,
      y: number,
      size: number,
      ...rest: [string, string, Setting?]
    ) {
      const { up } = measure(string, size, true);
      s.text(string, x, y + up, size, ...rest);
      return y + up;
    },
    /** Her logo in place of the name: its own colours, glossy and raised. */
    logo(x: number, y: number, w: number, h: number, align?: string) {
      const image = look.logo!,
        z = Math.min(w / image.width, h / image.height),
        lw = image.width * z,
        lh = image.height * z,
        lx = align === "center" ? x + (w - lw) / 2 : x,
        ly = align === "center" ? y + (h - lh) / 2 : y;
      boxes.push([lx, ly, lw, lh]);
      const stamp = Object.assign(document.createElement("canvas"), {
          width: Math.ceil(lw),
          height: Math.ceil(lh),
        }),
        t = stamp.getContext("2d")!;
      t.drawImage(image, 0, 0, lw, lh);
      t.globalCompositeOperation = "source-in";
      t.fillStyle = INK;
      t.fillRect(0, 0, lw, lh);
      queue.push([
        "#000",
        "#000",
        (ctx) => ctx.drawImage(ctx === c ? image : stamp, lx, ly, lw, lh),
      ]);
      return ly + lh;
    },
    /** `floating`: the motif on a layer of its own; otherwise printed, faded. */
    print(floating: boolean) {
      const on = look.motif !== "aucun" && look.pattern !== "aucun",
        giant = look.pattern === "geant",
        layer = floating ? make((W * BLEED) / 1.5, (H * BLEED) / 1.5) : null;
      if (layer) {
        layer.scale(1 / 1.5, 1 / 1.5);
        layer.translate(((BLEED - 1) / 2) * W, ((BLEED - 1) / 2) * H);
      }
      if (on)
        for (const [x, y, r, turn, second, shape] of scatter(look, [W, H])) {
          // The motif flows around the words: a piece that would touch one is left out.
          if (
            !giant &&
            !free(
              x,
              y,
              look.pattern === "couronne"
                ? r * 0.9
                : r * 1.05 + (floating ? 40 : 24),
            )
          )
            continue;
          const colour = second ? look.two : look.one,
            tone = mix(colour, look.base, giant ? 0.5 : floating ? 0 : 0.5);
          if (layer) {
            layer.fillStyle = tone;
            glyph(layer, look, x, y, r, turn, 0, shape);
          } else {
            c.save();
            if (look.motif === "logo") c.globalAlpha = 0.4;
            c.fillStyle = tone;
            glyph(c, look, x, y, r, turn, 0, shape);
            c.restore();
          }
        }
      for (const op of queue) put(...op);
      return layer ? [c.canvas, m.canvas, layer.canvas] : [c.canvas, m.canvas];
    },
  };
  return s;
}

export function inks(look: Dressed) {
  const light = contrast("#ffffff", look.base) > contrast("#0b0b0b", look.base);
  const plain = readable(
    mix(
      contrast(look.one, look.base) > contrast(look.two, look.base)
        ? look.one
        : look.two,
      light ? "#ffffff" : "#0b0b0b",
      0.25,
    ),
    look.base,
    7,
  );
  const metal = look.metal && readable(metals[look.metal], look.base, 3.6);
  return {
    main: metal || plain,
    relief: metal ? FOIL : INK,
    quiet: readable(mix(plain, look.base, 0.12), look.base, 5.5),
    mark: metal || readable(look.two, look.base, 2.2),
    gauge: metal ? FOIL : RAISED,
    groove: mix(look.base, light ? "#ffffff" : "#000000", 0.18),
  };
}
export const small = { big: false };

/** The bottom of the quieter cards: points, road to the next reward. */
function footer(s: Sheet, ink: Ink, now: Standing, size: number, top = 1290) {
  const { wide } = s.text(now.balance, 74, top, size, ink.main, ink.relief);
  s.text(now.unit, 74 + wide + 22, top, 48, ink.quiet, PRESSED, small);
  s.add(ink.groove, "rgb(0,48,0)", (x) => {
    x.beginPath();
    x.roundRect(84, 1366, W - 168, 14, 7);
    x.fill();
  });
  s.add(ink.mark, ink.gauge, (x) => {
    x.beginPath();
    x.roundRect(84, 1364, (W - 168) * now.share, 18, 9);
    x.fill();
  });
  s.keep(84, 1364, W - 168, 18);
  s.text(now.line, 84, 1456, 48, ink.quiet, PRESSED, { ...small, fit: 856 });
}
const arc =
  (
    cx: number,
    cy: number,
    r: number,
    from: number,
    to: number,
    wide: number,
  ): Paint =>
  (x) => {
    x.lineWidth = wide;
    x.lineCap = "round";
    x.beginPath();
    x.arc(cx, cy, r, from - Math.PI / 2, to - Math.PI / 2);
    x.stroke();
  };

const fronts: Record<
  PrintedLook["layout"],
  (s: Sheet, look: PrintedLook, ink: Ink, now: Standing) => void
> = {
  titre(s, look, ink, now) {
    const words = look.salon.trim().split(/\s+/),
      last = words.pop()!,
      first = words.join(" ");
    let y = 92;
    if (look.logo) s.logo(84, 100, W - 168, 460);
    else {
      if (first)
        y =
          s.hang(first, 82, y, s.fit(first, 116, 840), ink.main, ink.relief) +
          40;
      s.hang(last, 72, y, s.fit(last, 520, 872, 420), ink.main, ink.relief);
    }
    footer(s, ink, now, 300);
  },
  discret(s, look, ink, now) {
    if (look.logo) s.logo(84, 92, 520, 200);
    else
      s.hang(
        look.salon,
        82,
        98,
        s.fit(look.salon, 128, 850),
        ink.main,
        ink.relief,
      );
    footer(s, ink, now, 150);
  },
  centre(s, look, ink, now) {
    const cx = W / 2,
      cy = 1140,
      shell = look.motif === "aucun",
      rings = shell ? 13 : 1;
    // Growth lines of a shell; with a motif, one single arc around the points.
    for (let i = 0; i < rings; i++) {
      const r = 230 + i * 45,
        a = shell ? 0.95 - i * 0.02 : 2.2,
        earned = i < Math.round(rings * now.share);
      if (shell)
        s.add(
          earned ? ink.mark : ink.groove,
          earned ? ink.gauge : "rgb(0,70,0)",
          arc(cx, cy, r, -a, a, earned ? 8 : 5),
        );
      else {
        s.add(ink.groove, "rgb(0,60,0)", arc(cx, cy, r, -a, a, 12));
        s.add(
          ink.mark,
          ink.gauge,
          arc(cx, cy, r, -a, -a + 2 * a * now.share, 18),
        );
        s.keep(cx - 244, cy - 244, 488, 410);
      }
    }
    if (look.logo) s.logo(162, 110, W - 324, 290, "center");
    else
      s.hang(
        look.salon,
        cx,
        look.pattern === "couronne" && !shell ? 190 : 120,
        s.fit(
          look.salon,
          shell ? 176 : 210,
          look.pattern === "couronne" ? 700 : 850,
          170,
        ),
        ink.main,
        ink.relief,
        { align: "center" },
      );
    s.text(now.balance, cx, cy + 56, 236, ink.main, ink.relief, {
      align: "center",
    });
    s.text(now.unit, cx, cy + 128, 50, ink.quiet, PRESSED, {
      align: "center",
      ...small,
    });
    s.text(
      now.line,
      cx,
      look.pattern === "couronne" && !shell ? 1392 : 1430,
      48,
      ink.quiet,
      PRESSED,
      {
        align: "center",
        ...small,
        fit: look.pattern === "couronne" ? 740 : 870,
      },
    );
  },
  embleme(s, look, ink, now) {
    const cx = W / 2,
      cy = 620,
      r = 330;
    s.add(look.base, FLAT, (x) => {
      x.beginPath();
      x.arc(cx, cy, r + 40, 0, 7);
      x.fill();
    });
    s.add(ink.groove, "rgb(0,60,0)", arc(cx, cy, r, 0, 2 * Math.PI, 12));
    s.add(ink.mark, ink.gauge, arc(cx, cy, r, 0, 2 * Math.PI * now.share, 20));
    s.keep(cx - r - 22, cy - r - 22, 2 * r + 44, 2 * r + 44);
    if (look.logo) s.logo(cx - 215, cy - 215, 430, 430, "center");
    else
      s.add(ink.main, ink.relief, (x) =>
        glyph(
          x,
          look,
          cx,
          cy,
          [...look.letter].length > 1 ? 225 : 205,
          0,
          0,
          "lettre",
        ),
      );
    if (!look.logo)
      s.hang(
        look.salon,
        cx,
        1056,
        s.fit(look.salon, 116, 820, 110),
        ink.main,
        ink.relief,
        { align: "center" },
      );
    const { wide } = s.text(now.balance, cx, 1330, 150, ink.main, ink.relief, {
      align: "center",
    });
    s.text(now.unit, cx + wide / 2 + 18, 1330, 46, ink.quiet, PRESSED, small);
    s.text(now.line, cx, 1430, 48, ink.quiet, PRESSED, {
      align: "center",
      ...small,
      fit: 860,
    });
  },
  affiche(s, look, ink, now) {
    const words = look.salon.toUpperCase().trim().split(/\s+/);
    const lines =
      words.length > 3
        ? [words.slice(0, 2).join(" "), words.slice(2).join(" ")]
        : words;
    if (look.logo) s.logo(66, 84, W - 132, 800);
    else {
      const sizes = lines.map((line) => s.fit(line, 900, 896, 800)),
        heights = lines.map((line, i) => {
          return sizes[i]! / s.fit(line, 1e4, 1e6, 1);
        });
      const k = Math.min(
        1,
        (826 - 26 * (lines.length - 1)) / heights.reduce((a, b) => a + b, 0),
      ); // stays above the ten marks
      let y = 78;
      lines.forEach((line, i) => {
        s.hang(line, 62, y, sizes[i]! * k, ink.main, ink.relief);
        y += heights[i]! * k + 26;
      });
    }
    // Ten marks (her letter, her motif, or drops), one per tenth of the road.
    const id: Shape =
      look.motif === "aucun" || look.motif === "logo" ? "perle" : look.motif;
    for (let i = 0; i < 10; i++) {
      const x0 = 124 + (i % 5) * 194,
        y0 = 1012 + Math.floor(i / 5) * 158,
        full = i < Math.round(10 * now.share);
      s.add(
        full ? readable(look.one, look.base, 1.5) : ink.quiet,
        full ? INK : "rgb(0,110,120)",
        (x) => {
          if (x === s.m && full && id === "perle") {
            const dome = x.createRadialGradient(x0, y0, 0, x0, y0, 56);
            for (let q = 0; q <= 8; q++)
              dome.addColorStop(
                q / 8,
                `rgb(0,${Math.round(128 + 127 * Math.sqrt(1 - (q / 8) ** 2))},255)`,
              );
            x.fillStyle = dome;
          }
          glyph(x, look, x0, y0, id === "perle" ? 70 : 62, 0, full ? 0 : 8, id);
        },
      );
    }
    s.keep(50, 942, W - 100, 300);
    const { wide } = s.text(now.balance, 64, 1452, 170, ink.main, ink.relief);
    s.text(now.unit, 64 + wide + 22, 1452, 46, ink.main, INK, small);
    s.text(now.short[0], W - 70, 1394, 46, ink.main, INK, {
      align: "right",
      ...small,
      fit: 420,
    });
    s.text(now.short[1], W - 70, 1452, 46, ink.main, INK, {
      align: "right",
      ...small,
      fit: 420,
    });
  },
};

function back(
  s: Sheet,
  look: PrintedLook,
  ink: Ink,
  now: Standing,
  holder: Holder,
) {
  const centre = ["centre", "embleme"].includes(look.layout),
    x = centre ? W / 2 : 84,
    align = centre ? ("center" as const) : ("left" as const),
    loud = look.layout === "affiche",
    up = (t: string) => (loud ? t.toUpperCase() : t);
  const title = up(
    // No reward yet: nothing is promised, the back only carries the name.
    !holder.rewards.length
      ? look.salon
      : centre && holder.client
        ? `Pour ${holder.client}`
        : "À offrir",
  );
  s.hang(
    title,
    x,
    140,
    s.fit(title, 300, centre ? 760 : 820, 200),
    ink.main,
    ink.relief,
    { align },
  );
  // Three at most: the last one within reach, then the next ones.
  const from = Math.max(
    0,
    Math.min(
      holder.rewards.length - 3,
      holder.rewards.findLastIndex(({ cost }) => cost <= holder.balance),
    ),
  );
  holder.rewards.slice(from, from + 3).forEach(({ name, cost }, i) => {
    const y = 600 + i * 248,
      got = cost <= holder.balance;
    s.text(
      up(name),
      x,
      y,
      96,
      got ? ink.mark : ink.main,
      got ? ink.gauge : ink.relief,
      { align, fit: 760 },
    );
    s.text(
      got ? "disponible" : `${count(cost)} points`,
      x,
      y + 72,
      48,
      ink.quiet,
      PRESSED,
      { align, ...small },
    );
  });
  s.text(
    holder.rewards.length
      ? "À demander sur place, pendant votre rendez-vous."
      : now.line,
    x,
    1392,
    44,
    ink.quiet,
    PRESSED,
    { align, ...small, fit: 800 },
  );
}

/** `k`: scale of the print (thumbnails), `side`: "front" to leave the back out. */
export function printCard(
  look: PrintedLook,
  holder: Holder,
  {
    k = 1,
    side,
    flat = false,
  }: {
    k?: number;
    side?: "front" | undefined;
    /** All on one sheet, for a device that cannot draw the card. */
    flat?: boolean;
  } = {},
) {
  const ink = inks(look),
    now = standing(holder),
    front = face(look, k);
  fronts[look.layout](front, look, ink, now);
  const sheets = front.print(!flat);
  if (side !== "front") {
    const rear = face(look, k);
    back(rear, look, ink, now, holder);
    sheets.push(...rear.print(false));
  }
  return sheets; // front colour, front relief, front motif, back colour, back relief
}

/** The room around the card: quiet, always far from the card's own tone. */
export function room(look: PrintedLook) {
  const dark = contrast("#ffffff", look.base) > 4.5,
    field = dark
      ? mix(look.base, "#ebe5db", 0.84)
      : mix(
          contrast("#ffffff", look.edge) > 3 ? look.edge : look.one,
          "#0d0b10",
          0.62,
        );
  return {
    field,
    pool: mix(field, "#ffffff", dark ? 0.55 : 0.17),
    ink: readable(look.base, field, 7),
  };
}

/** The card, said: the same facts as its two sides. */
export function describeCard(
  look: PrintedLook,
  holder: Holder,
  turned: boolean,
) {
  const { line, balance, unit } = standing(holder);
  if (turned)
    return `Dos de la carte. ${holder.rewards.map(({ name, cost }) => `${name} : ${cost <= holder.balance ? "disponible" : `${count(cost)} points`}`).join(". ")}. Toucher pour retourner.`;
  return `Carte de fidélité ${look.salon}${holder.client ? `, ${holder.client}` : ""}. ${balance} ${unit}. ${line ? `${line}. ` : ""}Toucher pour retourner.`;
}

export const initial = (name: string) =>
  (name.match(/\p{L}|\p{N}/u)?.[0] ?? "·").toUpperCase();
/** Her saved choices with her account's words; `logo`: read, or not there. */
export const printed = (
  { name, letter, ...look }: LoyaltyCardLook,
  business: string,
  logo?: Logo,
): PrintedLook => {
  const salon =
    name?.trim() ||
    (business.length > 28 ? `${business.slice(0, 27).trimEnd()}…` : business);
  return { ...look, salon, letter: letter?.trim() || initial(salon), logo };
};

/** Every face this look prints must be there before its first drawing. */
export const loadFaces = (
  look: Pick<LoyaltyCardLook, "font">,
  words: string,
) => {
  const [weight, face, , bodyWeight, body] = fonts[look.font];
  return Promise.all(
    [
      `${weight} 9px ${face}`,
      `${bodyWeight} 9px ${body}`,
      ...(look.font === "bodoni"
        ? [`600 9px ${face}`]
        : look.font === "news"
          ? [`500 9px ${face}`]
          : []),
    ].map((font) => document.fonts.load(font, `Aé ${words}`)),
  ).catch(() => undefined);
};
