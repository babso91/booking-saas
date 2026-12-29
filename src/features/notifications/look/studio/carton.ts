import {
  contrast,
  face,
  FLAT,
  glyph,
  H,
  harmonies,
  inks,
  loadFaces,
  mix,
  printed,
  small,
  W,
  type Dressed,
  type Ink,
  type Logo,
  type Sheet,
  type Size,
  type Trio,
} from "@/features/loyalty/card/print";
import { createScene } from "@/features/loyalty/card/scene";

import type { EmailLook } from "../schemas";

// The card at the top of an email: the loyalty card's own engine, lying down.
// Nothing about points here: a name, a pattern, a matter, and light on it.

export type EmailLayout = EmailLook["card"]["layout"];
/** Her choices with her account's words; `logo`: read, or not there. */
export type Carton = Dressed & {
  layout: EmailLayout;
  line: string | null;
  background: string;
};
export const cartonOf = (
  { card, line, background }: Pick<EmailLook, "card" | "line" | "background">,
  business: string,
  logo?: Logo,
): Carton => ({
  ...printed({ ...card, layout: "centre" }, business, logo),
  layout: card.layout,
  line,
  background,
});

export const cartonLayouts: Record<EmailLayout, string> = {
  centre: "Au centre",
  partout: "Partout",
  embleme: "Emblème",
  geante: "Lettre géante",
  affiche: "Affiche",
  titre: "Grand titre",
};

/** A starting point: everything but her name, letters, logo and words. */
export type CartonModel = Omit<
  EmailLook["card"],
  "v" | "name" | "letter" | "logo"
> &
  Pick<EmailLook, "background" | "patternedBackground" | "style">;
type Card = EmailLook["card"];
const model = (
  matter: Card["matter"],
  layout: EmailLayout,
  font: Card["font"],
  [base, one, two]: Trio,
  motif: Card["motif"],
  pattern: Card["pattern"],
  size: Card["size"],
  style: EmailLook["style"],
  background: string,
  more: Partial<CartonModel> = {},
): CartonModel => ({
  ...{ matter, layout, font, base, one, two, edge: two, metal: null },
  ...{ gild: false, motif, pattern, size, style, background },
  patternedBackground: false,
  ...more,
});
export const cartonModels: Record<string, CartonModel> = {
  "Velours doré": model(
    ...(["velours", "embleme", "marcellus"] as const),
    ["#3b0a1c", "#7d2740", "#e3b75e"],
    ...(["lettre", "toile", 0, "lettre", "#e8cfc8"] as const),
    { metal: "or", gild: true, patternedBackground: true },
  ),
  Résine: model(
    ...(["resine", "centre", "news"] as const),
    harmonies.Indigo,
    ...(["vague", "seme", 1, "affiche", "#ff9e0d"] as const),
    { metal: "argent" },
  ),
  Acier: model(
    ...(["metal", "affiche", "shoulders"] as const),
    ["#8f979f", "#23272c", "#e2521d"],
    ...(["eclair", "geant", 1, "billet", "#e2521d"] as const),
  ),
  Holographique: model(
    ...(["holo", "geante", "shoulders"] as const),
    ["#c9ccd8", "#2333f5", "#0e0e10"],
    ...(["lettre", "pluie", 0, "affiche", "#2333f5"] as const),
    { edge: "#2333f5", patternedBackground: true },
  ),
  Paillettes: model(
    ...(["paillettes", "affiche", "shoulders"] as const),
    ["#ff5fa8", "#ffe3ef", "#fff3b8"],
    ...(["coeur", "aucun", 1, "affiche", "#5a0a33"] as const),
    { edge: "#c01563" },
  ),
  Papier: model(
    ...(["papier", "titre", "italique"] as const),
    harmonies.Olive,
    ...(["feuille", "couronne", 0, "lettre", "#2c4435"] as const),
  ),
  "Lettres partout": model(
    ...(["laque", "partout", "jost"] as const),
    ["#f5b81f", "#1b1917", "#ffffff"],
    ...(["lettre", "seme", 0, "billet", "#1b1917"] as const),
    { edge: "#1b1917", patternedBackground: true },
  ),
  Nacre: model(
    ...(["nacre", "centre", "bodoni"] as const),
    ["#eae5dc", "#c97a58", "#8fa183"],
    ...(["lune", "toile", 1, "lettre", "#c97a58"] as const),
    { metal: "cuivre", edge: "#c97a58" },
  ),
};

export const noImages: EmailLook["images"] = {
  cardGif: null,
  cardWebp: null,
  still: null,
  frieze: null,
  motif: null,
  background: null,
};
const { style, background, patternedBackground, ...card } =
  cartonModels["Velours doré"]!;
/** Where she starts, before she has chosen anything. */
export const firstLook: EmailLook = {
  v: 1,
  card: { v: 1, name: null, letter: null, logo: null, ...card },
  background,
  patternedBackground,
  style,
  line: null,
  showCard: true,
  signature: null,
  phrases: {
    confirmation: null,
    reminder: null,
    changed: null,
    cancelled: null,
    slotFreed: null,
    refunded: null,
  },
  images: noImages,
};

const LYING: Size = [H, W];
const [w, h] = LYING;
const PRESSED = "rgb(0,78,0)";
const middle = { align: "center" } as const;
/** null: her logo takes the place of her name. */
const nameOf = (look: Carton) =>
  look.logo
    ? null
    : { words: look.salon.trim().split(/\s+/), name: look.salon };

const fronts: Record<EmailLayout, (s: Sheet, look: Carton, ink: Ink) => void> =
  {
    centre(s, look, ink) {
      const own = nameOf(look);
      if (!own) s.logo(w / 2 - 430, 250, 860, 430, "center");
      else {
        const two = own.words.length > 1 && own.name.length > 11;
        const lines = two
          ? [own.words.slice(0, -1).join(" "), own.words.at(-1)!]
          : [own.name];
        const size = Math.min(...lines.map((l) => s.fit(l, 330, 1120, 250)));
        let y = two ? 210 : 370;
        for (const l of lines)
          y =
            s.hang(l, w / 2, y, size, ink.main, ink.relief, middle) +
            size * 0.24;
      }
      if (look.line)
        s.text(look.line, w / 2, 880, 58, ink.quiet, PRESSED, {
          ...middle,
          ...small,
          fit: 900,
        });
    },
    partout(s, look, ink) {
      const size = s.fit(look.salon, 150, 960, 130);
      // The band also makes room for the small line, at its full size of 50.
      const line = look.line
        ? Math.min(884, 5e4 / s.fit(look.line, Infinity, 1e3, Infinity, false))
        : 0;
      const wide = Math.max(
        (look.logo ? 620 : s.wide(look.salon, size)) + 184,
        line && line + 320,
      );
      const under = look.line ? 84 : 0;
      const tall = (look.logo ? 420 : 270) + under;
      const [x0, y0] = [w / 2 - wide / 2, h / 2 - tall / 2];
      const at = h / 2 - under / 2;
      s.add(look.base, "rgb(0,170,0)", (x) => {
        x.beginPath();
        x.roundRect(x0, y0, wide, tall, tall / 2);
        x.fill();
      });
      s.add(ink.mark, ink.gauge, (x) => {
        x.lineWidth = 9;
        x.beginPath();
        x.roundRect(x0 + 18, y0 + 18, wide - 36, tall - 36, tall / 2 - 18);
        x.stroke();
      });
      s.keep(x0 + 24, y0 + 24, wide - 48, tall - 48);
      if (look.logo) s.logo(w / 2 - 290, at - 150, 580, 300, "center");
      else s.middle(look.salon, w / 2, at, size, ink.main, ink.relief);
      if (look.line)
        s.text(look.line, w / 2, y0 + tall - 70, 50, ink.quiet, PRESSED, {
          ...middle,
          ...small,
          fit: wide - 320,
        });
    },
    embleme(s, look, ink) {
      const [cx, cy, r] = look.line ? [w / 2, 368, 244] : [w / 2, 420, 272];
      const disc = (x: CanvasRenderingContext2D, radius: number) => {
        x.beginPath();
        x.arc(cx, cy, radius, 0, 7);
      };
      s.add(look.base, FLAT, (x) => {
        disc(x, r + 34);
        x.fill();
      });
      s.add(ink.mark, ink.gauge, (x) => {
        x.lineWidth = 16;
        disc(x, r);
        x.stroke();
      });
      s.keep(cx - r - 18, cy - r - 18, 2 * r + 36, 2 * r + 36);
      if (look.logo) s.logo(cx - 180, cy - 180, 360, 360, "center");
      else
        s.add(ink.main, ink.relief, (x) =>
          glyph(
            ...([x, look, cx, cy] as const),
            [...look.letter].length > 1 ? 186 : 170,
            ...([0, 0, "lettre"] as const),
          ),
        );
      const size = s.fit(look.salon, 128, 1100, 120);
      s.hang(look.salon, cx, cy + 370, size, ink.main, ink.relief, middle);
      if (look.line)
        s.text(look.line, cx, 930, 50, ink.quiet, PRESSED, {
          ...middle,
          ...small,
          fit: 900,
        });
    },
    geante(s, look, ink) {
      if (look.logo) s.logo(w * 0.46, 120, w * 0.48, h - 240, "center");
      else {
        s.add(ink.main, ink.relief, (x) =>
          glyph(x, look, w * 0.68, h * 0.5, 455, -0.08, 0, "lettre"),
        );
        s.keep(w * 0.42, 40, w * 0.55, h - 80);
      }
      const size = s.fit(look.salon, 118, 560, 150);
      s.hang(look.salon, 84, 92, size, ink.main, ink.relief);
      if (look.line)
        s.text(look.line, 86, 930, 58, ink.quiet, PRESSED, {
          ...small,
          fit: 520,
        });
    },
    affiche(s, look, ink) {
      const own = nameOf(look);
      const under = look.line ? 84 : 0;
      if (look.line)
        s.text(look.line, 78, 942, 54, ink.quiet, PRESSED, {
          ...small,
          fit: 1000,
        });
      if (!own) return void s.logo(90, 90, w - 180, h - 180 - under, "center");
      const words = own.words.map((word) => word.toUpperCase());
      const lines =
        words.length > 2
          ? [words.slice(0, -1).join(" "), words.at(-1)!]
          : words;
      const sizes = lines.map((l) => s.fit(l, 1400, w - 150));
      const tall = lines.map((l, i) => sizes[i]! / s.fit(l, 1e4, 1e6, 1));
      const all = tall.reduce((a, b) => a + b, 0);
      const gaps = 34 * (lines.length - 1);
      const k = Math.min(1, (h - 150 - under - gaps) / all);
      let y = (h - under - all * k - gaps) / 2;
      lines.forEach((l, i) => {
        s.hang(l, 72, y, sizes[i]! * k, ink.main, ink.relief);
        y += tall[i]! * k + 34;
      });
    },
    titre(s, look, ink) {
      const own = nameOf(look);
      if (!own) s.logo(90, 90, w * 0.62, 420);
      else {
        const last = own.words.at(-1)!;
        const first = own.words.slice(0, -1).join(" ");
        let y = 96;
        if (first) {
          const size = s.fit(first, 150, 1300);
          y = s.hang(first, 90, y, size, ink.main, ink.relief) + 60;
        }
        const size = s.fit(last, 640, w - 170, 460);
        s.hang(last, 78, y, size, ink.main, ink.relief);
      }
      if (look.line)
        s.text(look.line, 90, 930, 60, ink.quiet, PRESSED, {
          ...small,
          fit: 1000,
        });
    },
  };

function print(look: Carton) {
  const sheet = face(look, 1, LYING);
  fronts[look.layout](sheet, look, inks(look));
  // Its back is never seen.
  const rear = canvasOf(8, 8);
  rear.getContext("2d")!.fillStyle = look.base;
  rear.getContext("2d")!.fillRect(0, 0, 8, 8);
  return [...sheet.print(true), rear, rear];
}

export const canvasOf = (width: number, height: number) =>
  Object.assign(document.createElement("canvas"), { width, height });

export type CartonStage = NonNullable<ReturnType<typeof createStage>>;

/** null: this device cannot draw it. */
export function createStage() {
  const scene = createScene(canvasOf(1500, 1100), true);
  if (!scene) return null;
  // One sheet for every drawing.
  const sheet = canvasOf(1, 1);
  let worn: Carton | undefined;
  /** `t`, from 0 to 1: a whole loop. `light`: the card stays, light crosses. */
  function draw(
    target: HTMLCanvasElement,
    t: number,
    light = false,
    off = false,
  ) {
    if (!worn) return;
    const a = t * 2 * Math.PI;
    if (sheet.width !== target.width || sheet.height !== target.height)
      Object.assign(sheet, { width: target.width, height: target.height });
    scene!.snapshot(
      worn,
      sheet,
      light
        ? {
            ...{ rx: 0.1, ry: -0.2, rz: -0.025 },
            sweep: t < 0.02 || t > 0.98 ? -9 : -1.3 + t * 2.6,
          }
        : {
            rx: 0.1 + Math.sin(a) * 0.06,
            ry: -0.2 + Math.sin(a) * 0.24 + (Math.cos(a) - 1) * 0.05,
            rz: -0.025,
            lx: Math.sin(a) * 0.1,
            ly: Math.sin(a) * 0.16,
            sweep: t < 0.12 || t > 0.62 ? -9 : -1.3 + ((t - 0.12) / 0.5) * 2.6,
          },
      0.56,
    );
    if (off) lightsOut(sheet);
    onGround(target, sheet, off ? OFF : worn.background);
  }
  return {
    async wear(look: Carton) {
      await loadFaces(look, `${look.salon} ${look.letter} ${look.line ?? ""}`);
      worn = look;
      const sheets = print(look);
      scene.try(sheets);
      sheets.forEach((sheet) => (sheet.width = sheet.height = 0));
    },
    draw,
    /** The same card, its light out: a cancellation. */
    drawOff: (target: HTMLCanvasElement) => draw(target, 0, false, true),
    end: () => scene.end(),
  };
}
const OFF = "#4a4744"; // the head of a cancelled email (templates/customer.ts)

// By hand: Safari has no filter for a canvas.
function lightsOut(canvas: HTMLCanvasElement) {
  const x = canvas.getContext("2d")!;
  const image = x.getImageData(0, 0, canvas.width, canvas.height);
  const p = image.data;
  for (let i = 0; i < p.length; i += 4)
    p[i] =
      p[i + 1] =
      p[i + 2] =
        (p[i]! * 0.21 + p[i + 1]! * 0.72 + p[i + 2]! * 0.07) * 0.8;
  x.putImageData(image, 0, 0);
}

function onGround(
  target: HTMLCanvasElement,
  drawn: HTMLCanvasElement,
  ground: string,
) {
  const x = target.getContext("2d")!;
  x.fillStyle = ground;
  x.fillRect(0, 0, target.width, target.height);
  x.drawImage(drawn, 0, 0);
  hem(target, ground);
}
/** Its foot joins the colour of the email without a seam. */
function hem(target: HTMLCanvasElement, ground: string) {
  const { width, height } = target;
  const x = target.getContext("2d")!;
  const fade = x.createLinearGradient(0, height * 0.88, 0, height * 0.985);
  fade.addColorStop(0, `${ground}00`);
  fade.addColorStop(1, ground);
  x.fillStyle = fade;
  x.fillRect(0, height * 0.88, width, height);
}

const own = (look: Carton) =>
  look.motif === "aucun" || (look.motif === "logo" && !look.logo)
    ? "lettre"
    : look.motif;

/** Her pattern from edge to edge, at the foot of the email. */
export function drawFrieze(look: Carton, canvas: HTMLCanvasElement) {
  const { width, height } = canvas;
  const x = canvas.getContext("2d")!;
  const ink = inks(look);
  const step = height * 0.62;
  x.fillStyle = look.base;
  x.fillRect(0, 0, width, height);
  for (let j = 0; j < 2; j++)
    for (let i = -1; i * step < width + step; i++) {
      x.fillStyle = (i + j) % 3 ? ink.main : ink.mark;
      const at = i * step + (j ? step / 2 : 0) + step * 0.3;
      const turn = (i + j) % 2 ? 0.12 : -0.12;
      const y = height * (j ? 0.72 : 0.28);
      glyph(x, look, at, y, height * 0.17, turn, 0, own(look));
    }
}
/** Beside her signature. */
export function drawBadge(look: Carton, canvas: HTMLCanvasElement) {
  const n = canvas.width;
  const x = canvas.getContext("2d")!;
  x.fillStyle = look.base;
  x.fillRect(0, 0, n, n);
  x.fillStyle = inks(look).main;
  glyph(x, look, n / 2, n / 2, n * 0.27, 0, 0, own(look));
}
/** Behind the email: a tile that repeats without a seam. */
export function drawPaper(look: Carton, canvas: HTMLCanvasElement) {
  const n = canvas.width;
  const x = canvas.getContext("2d")!;
  const hue =
    contrast(look.background, "#000000") < 1.6 ? look.base : look.background;
  x.fillStyle = mix(hue, "#ffffff", 0.86);
  x.fillRect(0, 0, n, n);
  x.fillStyle = mix(hue, "#ffffff", 0.55);
  if (own(look) === "logo") x.globalAlpha = 0.28;
  for (const at of [0.25, 0.75])
    glyph(
      ...([x, look, at * n, at * n, n * 0.15] as const),
      at < 0.5 ? -0.16 : 0.16,
      0,
      own(look),
    );
}
