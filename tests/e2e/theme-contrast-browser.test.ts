import type { Frame, Page } from "playwright";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { showcaseOf } from "@/features/experience/catalog/model";
import type { SiteConfig } from "@/features/experience/engine/config";
import { bookingFormats } from "@/features/public-booking/formats";
import { ensureReadable } from "@/features/experience/engine/harmony";
import { sampleCatalog } from "@/features/experience/fixtures/sample-sites";
import {
  CLIENT_VIEW_PATH,
  FRAME_SHOW,
} from "@/features/experience/studio/client-view-protocol";
import { universes } from "@/features/experience/studio/universes";

import { capture } from "./support/capture";
import { signedInPage } from "./support/ecrin";
import { APP, db, professionalWithVisit } from "./support/studio";

// Higani point 130, as it is really painted: each text of her page and of
// her booking against the pixels behind it (photos, gradients, veils), in
// each universe, on the brightest, the middle and the darkest photo, with
// the universe's colours and with hostile ones (made readable as published).

const HOSTILE = {
  bg: "#E9E4DA",
  ink: "#DAD3C6",
  paper: "#FFF7E8",
  inkOnPaper: "#FFEFD0",
  accent: "#FFF1D6",
  onAccent: "#FFFFFF",
  muted: "#E0D8C8",
  line: "#DDD5C5",
};

/** One colour, or a busy scene: light and dark masses, stripes, specks. */
async function photo(tone: string) {
  if (tone !== "busy")
    return sharp({
      create: { width: 64, height: 80, channels: 3, background: tone },
    })
      .jpeg({ quality: 100 })
      .toBuffer();
  const spots = Array.from({ length: 60 }, (_, n) => {
    const at = (k: number, of: number) => (n * k * 7919) % of;
    const light = [0, 255, 40, 220, 128][n % 5]!;
    return `<ellipse cx="${at(3, 400)}" cy="${at(5, 500)}" rx="${8 + at(11, 70)}" ry="${8 + at(13, 70)}" fill="rgb(${light},${(light + n * 9) % 256},${(light + n * 17) % 256})"/>`;
  }).join("");
  const stripes = Array.from(
    { length: 14 },
    (_, n) =>
      `<rect x="${n * 30}" width="9" height="500" fill="${n % 2 ? "#fff" : "#000"}" opacity=".55"/>`,
  ).join("");
  return sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500"><rect width="400" height="500" fill="#8a7a6a"/>${spots}${stripes}</svg>`,
    ),
  )
    .jpeg({ quality: 92 })
    .toBuffer();
}

const luminance = (color: number[]) => {
  const [r, g, b] = color.map((value) => {
    const part = value / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratioOf = (a: number[], b: number[]) => {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

/** What was just changed is on screen. */
const painted = (frame: Frame) =>
  frame.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      ),
  );

type Measure = { text: string; ratio: number; need: number };

/** What is really painted: each visible text against the pixels behind it. */
async function measure(
  page: Page,
  frame: Frame,
  only: "all" | "disabled" = "all",
): Promise<Measure[]> {
  const texts = await frame.evaluate((which) => {
    const found: {
      text: string;
      x: number;
      y: number;
      w: number;
      h: number;
      color: number[];
      alpha: number;
      large: boolean;
      blend: boolean;
      cls: string;
    }[] = [];
    const context = document.createElement("canvas").getContext("2d")!;
    const rgba = (color: string) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      return [...context.getImageData(0, 0, 1, 1).data];
    };
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement!;
      if (
        !node.textContent!.trim() ||
        parent.closest(
          '[aria-hidden="true"], [data-blend-logotype], script, style, .sr-only, svg',
        )
      )
        continue;
      const style = getComputedStyle(parent);
      if (
        style.visibility === "hidden" ||
        style.display === "none" ||
        Boolean(parent.closest("button:disabled")) !== (which === "disabled")
      )
        continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const box of range.getClientRects()) {
        if (
          box.width < 4 ||
          box.height < 4 ||
          box.top < 0 ||
          box.left < 0 ||
          box.bottom > innerHeight ||
          box.right > innerWidth
        )
          continue;
        // Only what is on top there.
        const points = [
          [0.5, 0.5],
          [0.08, 0.5],
          [0.92, 0.5],
          [0.3, 0.2],
          [0.7, 0.8],
        ].map(([fx, fy]) =>
          document.elementFromPoint(
            box.left + box.width * fx!,
            box.top + box.height * fy!,
          ),
        );
        const mine = points.every(
          (top) => top && (parent.contains(top) || top.contains(parent)),
        );
        let alpha = 1,
          blend = false;
        for (let up: Element | null = parent; up; up = up.parentElement) {
          const s = getComputedStyle(up);
          alpha *= Number(s.opacity);
          if (s.mixBlendMode === "difference") blend = true;
        }
        if (alpha < 0.3) continue;
        if (!blend && !mine) continue;
        const size = parseFloat(style.fontSize);
        // Its line: a tight display face leaves empty room above and below.
        const line = parseFloat(style.lineHeight) || box.height;
        const trim = Math.max(0, (box.height - line) / 2);
        found.push({
          text: node.textContent!.trim().slice(0, 40),
          x: box.left,
          y: box.top + trim,
          w: box.width,
          h: box.height - 2 * trim,
          color: rgba(style.color),
          alpha,
          large:
            size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700),
          blend,
          cls:
            parent.closest("section,header,footer,dialog,button,a")?.tagName ??
            "",
        });
      }
    }
    return found;
  }, only);
  const hide = await frame.addStyleTag({
    content:
      "*{color:transparent!important;-webkit-text-fill-color:transparent!important;-webkit-text-stroke-color:transparent!important;transition:none!important;text-shadow:none!important}svg{visibility:hidden!important}",
  });
  await painted(frame);
  const shot = await page.screenshot();
  await hide.evaluate((node) => (node as Element).remove());
  await painted(frame);
  // WebKit paints them back late.
  await page.waitForTimeout(80);
  const { data, info } = await sharp(shot)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return texts.map((t) => {
    const [r, g, b] = t.color;
    const a = (t.alpha * t.color[3]!) / 255;
    const ratios: number[] = [];
    for (let y = Math.floor(t.y); y < t.y + t.h; y += 2)
      for (let x = Math.floor(t.x); x < t.x + t.w; x += 3) {
        const i = (y * info.width + x) * 3;
        if (i + 2 >= data.length) continue;
        const bg = [data[i]!, data[i + 1]!, data[i + 2]!];
        const fg = t.blend
          ? bg.map((v) => Math.abs(255 - v))
          : [r, g, b].map((v, k) => v! * a + bg[k]! * (1 - a));
        ratios.push(ratioOf(fg, bg));
      }
    ratios.sort((p, q) => p - q);
    return {
      text: t.text,
      ratio: ratios[Math.floor(ratios.length * 0.1)] ?? 21,
      need: t.large ? 3 : 4.5,
    };
  });
}

type Mark = { what: string; ratio: number };

/**
 * What is not text but must be seen (WCAG 1.4.11, 3:1): a field's edge, an
 * icon alone, what says a choice is chosen.
 */
async function marks(page: Page, frame: Frame): Promise<Mark[]> {
  const found = await frame.evaluate(() => {
    const list: {
      what: string;
      x: number;
      y: number;
      w: number;
      h: number;
      icon: boolean;
    }[] = [];
    const nodes = document.querySelectorAll<HTMLElement>(
      "input:not([type=radio]):not([type=checkbox]):not([type=hidden]), textarea, select, [aria-pressed=true], button > svg, a > svg, summary > svg",
    );
    for (const node of nodes) {
      const icon = node instanceof SVGElement;
      const host = icon ? (node as Element).parentElement! : node;
      if ((host as HTMLButtonElement).disabled) continue;
      const alone =
        !host.textContent!.trim() || host.hasAttribute("aria-label");
      if (icon && !alone) continue;
      // A field's edge is often its frame's.
      let edge: Element = node;
      for (let up = 0; !icon && up < 2; up += 1)
        if (
          parseFloat(getComputedStyle(edge).borderLeftWidth) === 0 &&
          edge.parentElement
        )
          edge = edge.parentElement;
      const box = edge.getBoundingClientRect();
      const top = document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2,
      );
      if (
        box.width < 4 ||
        box.left < 8 ||
        box.top < 8 ||
        box.right > innerWidth - 8 ||
        box.bottom > innerHeight - 8 ||
        !top ||
        !(edge.contains(top) || top.contains(edge) || host.contains(top))
      )
        continue;
      const name =
        host.getAttribute("aria-label") ??
        host.textContent!.trim().slice(0, 20);
      list.push({
        what: `${icon ? "icon" : node.matches("[aria-pressed]") ? "chosen" : "field"} ${name || (host as HTMLInputElement).name || host.id}`,
        x: box.left,
        y: box.top,
        w: box.width,
        h: box.height,
        icon,
      });
    }
    return list;
  });
  const { data, info } = await sharp(await page.screenshot())
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const pixel = (x: number, y: number) => {
    const at = (Math.round(y) * info.width + Math.round(x)) * 3;
    return [data[at]!, data[at + 1]!, data[at + 2]!];
  };
  return found.map(({ what, x, y, w, h, icon }) => {
    const middle = y + h / 2;
    const behind = pixel(x - (icon ? 2 : 5), middle);
    let ratio = 1;
    // Its whole drawing for an icon; for a box, its left edge.
    for (let px = x - 1; px <= x + (icon ? w : 4); px += 1)
      for (
        let py = icon ? y : middle - 4;
        py <= (icon ? y + h : middle + 4);
        py += 1
      )
        ratio = Math.max(ratio, ratioOf(pixel(px, py), behind));
    return { what, ratio };
  });
}

/** Each thing reached by Tab looks different from itself unfocused, at 3:1. */
async function unseenFocus(page: Page, frame: Frame, steps: number) {
  const unseen: string[] = [];
  for (let step = 0; step < steps; step += 1) {
    await page.keyboard.press("Tab");
    await page.waitForTimeout(260);
    const box = await frame.evaluate(() => {
      const node = document.activeElement as HTMLElement | null;
      if (!node || node === document.body) return null;
      if (node.dataset.tabbed) return "round" as const;
      node.dataset.tabbed = "1";
      const { x, y, width, height } = node.getBoundingClientRect();
      return {
        x,
        y,
        width,
        height,
        name:
          node.getAttribute("aria-label") ??
          node.textContent!.trim().slice(0, 24),
      };
    });
    if (box === "round") break;
    if (!box || box.width === 0 || box.y < 8 || box.y + box.height > 836)
      continue;
    const clip = {
      x: Math.max(0, box.x - 8),
      y: Math.max(0, box.y - 8),
      width: box.width + 16,
      height: box.height + 16,
    };
    const raw = async () =>
      (await sharp(await page.screenshot({ clip }))
        .removeAlpha()
        .raw()
        .toBuffer()) as Buffer;
    const focused = await raw();
    await frame.evaluate(() => {
      const node = document.activeElement as HTMLElement;
      node.dataset.was = "1";
      node.blur();
    });
    await page.waitForTimeout(260);
    const plain = await raw();
    await frame.evaluate(() => {
      const node = document.querySelector<HTMLElement>("[data-was]")!;
      delete node.dataset.was;
      node.focus({ preventScroll: true });
    });
    let seen = 0;
    for (let at = 0; at + 2 < Math.min(focused.length, plain.length); at += 3)
      if (
        ratioOf(
          [focused[at]!, focused[at + 1]!, focused[at + 2]!],
          [plain[at]!, plain[at + 1]!, plain[at + 2]!],
        ) >= 3
      )
        seen += 1;
    // At least one pixel of line along its perimeter.
    if (seen < box.width + box.height) unseen.push(`${box.name} (${seen})`);
  }
  await frame.evaluate(() =>
    document
      .querySelectorAll<HTMLElement>("[data-tabbed]")
      .forEach((node) => delete node.dataset.tabbed),
  );
  return unseen;
}

/** Under the pointer, then pressed: one button of each kind on screen. */
async function pointed(page: Page, frame: Frame) {
  const spots = await frame.evaluate(() => {
    const kinds = new Set<string>();
    return [
      ...document.querySelectorAll<HTMLElement>(
        "button:not(:disabled), a[href], summary, [role=radio]",
      ),
    ].flatMap((node) => {
      const box = node.getBoundingClientRect();
      const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
      const top = document.elementFromPoint(x, y);
      const kind = `${node.className}${node.getAttribute("aria-pressed")}`;
      if (
        box.width < 8 ||
        box.top < 0 ||
        box.bottom > innerHeight ||
        !top ||
        !node.contains(top) ||
        kinds.has(kind)
      )
        return [];
      kinds.add(kind);
      return [
        {
          x,
          y,
          name:
            node.getAttribute("aria-label") ??
            node.textContent!.trim().slice(0, 24),
        },
      ];
    });
  });
  const wrong: string[] = [];
  const look = async (what: string) => {
    await page.waitForTimeout(380);
    wrong.push(
      ...dim(await marks(page, frame)).map((text) => `${what}: ${text}`),
      ...failing(await measure(page, frame)).map((text) => `${what}: ${text}`),
    );
  };
  for (const { x, y, name } of spots.slice(0, 10)) {
    await page.mouse.move(x, y);
    await look(`hover ${name}`);
    await page.mouse.down();
    await look(`press ${name}`);
    // Let go elsewhere: nothing is chosen.
    await page.mouse.move(2, 2);
    await page.mouse.up();
    // A drag over a text selects it: not a state of the page.
    await frame.evaluate(() => getSelection()?.removeAllRanges());
    await page.waitForTimeout(200);
  }
  return wrong;
}

/** Her page in the client view's frame, this configuration shown. */
async function show(page: Page, config: SiteConfig) {
  await page.goto(`${APP}/api/health`);
  await page.evaluate(
    ({ path, message }) => {
      document.body.innerHTML = "";
      document.body.style.margin = "0";
      const frame = document.createElement("iframe");
      frame.style.cssText = "border:0;width:100vw;height:100vh;display:block";
      window.addEventListener("message", () =>
        frame.contentWindow!.postMessage(message, location.origin),
      );
      frame.src = path;
      document.body.append(frame);
    },
    {
      path: CLIENT_VIEW_PATH,
      message: {
        type: FRAME_SHOW,
        config,
        catalog: showcaseOf(sampleCatalog),
        hours: null,
        reviews: null,
      },
    },
  );
  await expect.poll(() => page.frames().length).toBe(2);
  const frame = page.frames()[1]!;
  await frame.waitForSelector("[data-site-section]", { timeout: 20_000 });
  // Her photo read, its veil faded to what it needs.
  await page.waitForTimeout(2600);
  return frame;
}

async function opened(width: number, colour: string) {
  const pro = await professionalWithVisit("Mila", "Lou");
  // Open every day: there is always a slot to choose.
  await db.query("delete from public.business_hours where business_id = $1", [
    pro.businessId,
  ]);
  for (let weekday = 0; weekday < 7; weekday += 1)
    await db.query(
      `insert into public.business_hours (business_id, weekday, starts_at, ends_at)
       values ($1, $2, '09:00', '19:00')`,
      [pro.businessId, weekday],
    );
  const { page } = await signedInPage(pro.browser, {
    appearance: null,
    width,
    height: 844,
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  // Her universe's own photos, from their site: only when asked by hand.
  if (colour !== "real") {
    const body = await photo(colour);
    await page.route("https://images.unsplash.com/**", (route) =>
      route.fulfill({
        contentType: "image/jpeg",
        body,
        headers: { "access-control-allow-origin": "*" },
      }),
    );
  }
  return page;
}

const themed = (id: keyof typeof universes, hostile: boolean): SiteConfig => {
  const base = universes[id].config;
  return ensureReadable(
    hostile
      ? {
          ...base,
          tokens: { ...base.tokens, palette: HOSTILE, cta: HOSTILE.paper },
        }
      : base,
  );
};

const dim = (found: Mark[]) =>
  found
    .filter(({ ratio }) => ratio < 3)
    .map(({ what, ratio }) => `${ratio.toFixed(2)} < 3 ${what}`);

const failing = (measures: Measure[], least?: number) =>
  measures
    .filter(({ ratio, need }) => ratio < (least ?? need))
    .map(
      ({ text, ratio, need }) => `${ratio.toFixed(2)} < ${need} « ${text} »`,
    );

const PHOTOS = [
  ["white", "#ffffff"],
  ["busy", "busy"],
  ["black", "#000000"],
  // Her universe's real photos, over the network: REAL_PHOTOS=1, by hand.
  ...(process.env.REAL_PHOTOS ? ([["real", "real"]] as const) : []),
] as const;
const WIDTHS = [320, 1280];
/** Every state of every format at both widths: long, by hand. */
const ALL = Boolean(process.env.ALL_STATES);
const IDS = Object.keys(universes) as (keyof typeof universes)[];

describe.each(IDS)("%s: every text reads where it is painted", (id) => {
  it.each(
    WIDTHS.flatMap((width) =>
      // Every photo on a phone; on a computer, the busiest (all by hand).
      PHOTOS.filter(
        ([tone]) => width === 320 || tone === "busy" || process.env.REAL_PHOTOS,
      ).map(([tone, colour]) => [width, tone, colour] as const),
    ),
  )(
    "her page at %i px, %s photos",
    async (width, tone, colour) => {
      const page = await opened(width, colour);
      for (const hostile of [false, true]) {
        const frame = await show(page, themed(id, hostile));
        const height = await frame.evaluate(
          () => document.documentElement.scrollHeight,
        );
        if (!hostile) await capture(page, `p130 ${id} ${tone} ${width}`);
        if (process.env.COMPARE && !hostile) {
          // As it was: without the veils (for a side by side, by hand).
          const before = await frame.addStyleTag({
            content: "[data-veil]{display:none!important}",
          });
          await capture(page, `p130 before ${id} ${tone} ${width}`);
          await before.evaluate((node) => (node as Element).remove());
        }
        let measured = 0;
        const wrong: string[] = [];
        for (let y = 0; y < height; y += 700) {
          await frame.evaluate((top) => window.scrollTo(0, top), y);
          await page.waitForTimeout(250);
          // Icons before texts: those are hidden to be measured, and WebKit
          // paints them back late.
          const seen = dim(await marks(page, frame));
          const measures = await measure(page, frame);
          measured += measures.length;
          wrong.push(...failing(measures).map((text) => `y ${y}: ${text}`));
          wrong.push(...seen);
        }
        expect(wrong, `hostile: ${hostile}`).toEqual([]);
        expect(measured).toBeGreaterThan(20);
      }
    },
    120_000,
  );
});

it.each(IDS)(
  "%s: her page pointed, pressed and walked by keyboard",
  async (id) => {
    const page = await opened(390, "busy");
    const wrong: string[] = [];
    for (const hostile of ALL ? [false, true] : [false]) {
      const frame = await show(page, themed(id, hostile));
      for (const place of [0, "prestations"] as const) {
        await frame.evaluate(
          (to) =>
            to === 0
              ? window.scrollTo(0, 0)
              : document.getElementById(to)?.scrollIntoView(),
          place,
        );
        await page.waitForTimeout(500);
        wrong.push(...(await pointed(page, frame)));
      }
      wrong.push(...(await unseenFocus(page, frame, 40)));
    }
    expect(wrong).toEqual([]);
  },
  400_000,
);

/** How strong the opening's veil is. */
const veil = (frame: Frame) =>
  frame.evaluate(() =>
    Number(
      getComputedStyle(
        document.querySelector("[data-site-section] [data-veil]")!,
      ).opacity,
    ),
  );

describe.each(["mila", "alma"] as const)("%s: a veil for this photo", (id) => {
  it.each(WIDTHS)(
    "at %i px: none on a dark one, more on a bright one",
    async (width) => {
      const strength = async (tone: string) => {
        const page = await opened(width, tone);
        const frame = await show(page, themed(id, false));
        // Its best run is far from a long task (50 ms): the others say how
        // busy the machine is.
        const cost = await frame.evaluate(() =>
          Math.min(
            ...performance
              .getEntriesByName("photo-veil")
              .map((entry) => entry.duration),
          ),
        );
        expect(cost).toBeLessThan(40);
        return veil(frame);
      };
      expect(await strength("#141414")).toBeLessThan(0.1);
      expect(await strength("#ffffff")).toBeGreaterThan(0.3);
    },
    90_000,
  );

  it("not loaded or unreadable: the full veil; then a fade, never a jump", async () => {
    const page = await opened(390, "#141414");
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    const body = await photo("#141414");
    await page.unroute("https://images.unsplash.com/**");
    await page.route("https://images.unsplash.com/**", async (route) => {
      await held;
      await route.fulfill({
        contentType: "image/jpeg",
        body,
        headers: { "access-control-allow-origin": "*" },
      });
    });
    const frame = await show(page, themed(id, false));
    const before = await veil(frame);
    expect(before).toBeGreaterThan(0.3);
    release();
    const seen: number[] = [before];
    for (let step = 0; step < 40; step += 1) {
      await page.waitForTimeout(40);
      seen.push(await veil(frame));
    }
    expect(seen.at(-1)).toBeLessThan(0.1);
    const jumps = seen.slice(1).map((value, at) => Math.abs(value - seen[at]!));
    expect(Math.max(...jumps)).toBeLessThan(0.3);

    await page.unroute("https://images.unsplash.com/**");
    await page.route("https://images.unsplash.com/**", (route) =>
      route.abort(),
    );
    const blocked = await show(page, themed(id, false));
    expect(await veil(blocked)).toBe(before);
  }, 90_000);
});

// Each format once at each width, the universes in turn.
describe.each(
  bookingFormats.flatMap((format, index) =>
    WIDTHS.map(
      (width, at) =>
        [
          format,
          width === 320 ? 390 : width,
          IDS[(index + at) % IDS.length]!,
        ] as const,
    ),
  ),
)("booking, %s at %i px (%s), hostile colours", (format, width, id) => {
  it("texts, fields, choices, focus and mistakes are seen at each step", async () => {
    const page = await opened(width, "#ffffff");
    const frame = await show(page, {
      ...themed(id, true),
      bookingFormat: format,
    });
    const wrong: string[] = [];
    const check = async (what: string, thorough = true) => {
      await page.waitForTimeout(700);
      wrong.push(
        ...dim(await marks(page, frame)).map((text) => `${what}: ${text}`),
        ...failing(await measure(page, frame)).map(
          (text) => `${what}: ${text}`,
        ),
        ...failing(await measure(page, frame, "disabled"), 3).map(
          (text) => `${what}, disabled: ${text}`,
        ),
      );
      const walked = format === "showcase" || format === "calendar";
      if (!thorough || !(ALL || (width === 390 && walked))) return;
      wrong.push(
        ...(await pointed(page, frame)).map((text) => `${what}, ${text}`),
        ...(await unseenFocus(page, frame, 60)).map(
          (text) => `${what}, focus: ${text}`,
        ),
      );
    };
    await frame
      .locator("[data-header-action]")
      .getByRole("button", { name: /Réserver/ })
      .click();
    const sheet = frame.getByRole("dialog", { name: /chez/ });
    const choose = sheet.getByRole("heading", {
      name: "Choisissez un créneau",
    });
    const details = sheet.getByRole("heading", { name: "Vos coordonnées" });
    const service = sheet.getByRole("button", { name: /Rehaussement/ }).first();
    await choose.or(service).first().waitFor();
    if (await service.isVisible()) {
      await check("services");
      await service.click();
      await choose.waitFor();
    }
    await check("slots");
    await sheet.getByRole("button", { name: "Filtrer" }).click();
    await sheet.getByRole("button", { name: "Matin" }).click();
    await check("a filter chosen", false);
    await sheet.getByRole("button", { name: "Tout afficher" }).click();
    const day = sheet.getByRole("button", { name: /, [1-9]\d* créneaux$/ });
    const time = sheet.getByRole("button", { name: /à \d{2}:\d{2}$/ });
    const next = sheet.getByRole("button", { name: /^Prochain créneau :/ });
    await day.or(time).or(next).first().waitFor();
    for (let turn = 0; turn < 4 && !(await details.isVisible()); turn += 1) {
      if (await time.first().isVisible()) await time.first().click();
      else if (await day.first().isVisible()) await day.first().click();
      else if (await next.isVisible()) await next.click();
      await page.waitForTimeout(1000);
    }
    await details.waitFor();
    const go = sheet.getByRole("button", { name: "Continuer" });
    // The colour of what is behind it: outlined, still a button.
    expect(
      await go.evaluate((node) => getComputedStyle(node).boxShadow),
    ).toContain("inset");
    await check("details");
    await go.click();
    await check("her mistakes");
    await capture(page, `p130 booking ${format} ${width}`);
    await sheet.getByLabel(/^Prénom/).fill("Inès");
    await sheet.getByLabel(/^Email/).fill("ines@client.test.local");
    await go.click();
    await sheet
      .getByRole("heading", { name: "Vérifiez et confirmez" })
      .waitFor();
    await check("review");
    expect(wrong).toEqual([]);
  }, 400_000);
});
