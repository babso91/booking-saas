import type { Frame, Page } from "playwright";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { showcaseOf } from "@/features/experience/catalog/model";
import type { SiteConfig } from "@/features/experience/engine/config";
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

async function photo(background: string) {
  return sharp({ create: { width: 64, height: 80, channels: 3, background } })
    .jpeg({ quality: 100 })
    .toBuffer();
}

type Measure = { text: string; ratio: number; need: number; at: string };

/** What is really painted: each visible text against the pixels behind it. */
async function measure(page: Page, frame: Frame): Promise<Measure[]> {
  const texts = await frame.evaluate(() => {
    const found: {
      text: string;
      x: number;
      y: number;
      w: number;
      h: number;
      color: string;
      alpha: number;
      large: boolean;
      blend: boolean;
      cls: string;
    }[] = [];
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
      if (style.visibility === "hidden" || style.display === "none") continue;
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
        found.push({
          text: node.textContent!.trim().slice(0, 40),
          x: box.left,
          y: box.top,
          w: box.width,
          h: box.height,
          color: style.color,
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
  });
  const hide = await frame.addStyleTag({
    content:
      "*{color:transparent!important;-webkit-text-fill-color:transparent!important;-webkit-text-stroke-color:transparent!important;transition:none!important;text-shadow:none!important}svg{visibility:hidden!important}",
  });
  const shot = await page.screenshot();
  await hide.evaluate((node) => (node as Element).remove());
  const { data, info } = await sharp(shot)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const lum = (r: number, g: number, b: number) => {
    const c = [r, g, b].map((v) => {
      const s = v / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
  };
  return texts.map((t) => {
    const m = /rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)/.exec(
      t.color,
    );
    const [r, g, b] = m
      ? [Number(m[1]), Number(m[2]), Number(m[3])]
      : [0, 0, 0];
    const a = t.alpha * (m?.[4] ? Number(m[4]) : 1);
    const ratios: number[] = [];
    for (let y = Math.floor(t.y); y < t.y + t.h; y += 2)
      for (let x = Math.floor(t.x); x < t.x + t.w; x += 3) {
        const i = (y * info.width + x) * 3;
        if (i + 2 >= data.length) continue;
        const bg = [data[i]!, data[i + 1]!, data[i + 2]!];
        const fg = t.blend
          ? bg.map((v) => Math.abs(255 - v))
          : [r, g, b].map((v, k) => v! * a + bg[k]! * (1 - a));
        const l1 = lum(fg[0]!, fg[1]!, fg[2]!),
          l2 = lum(bg[0]!, bg[1]!, bg[2]!);
        ratios.push((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05));
      }
    ratios.sort((p, q) => p - q);
    return {
      text: t.text,
      ratio: ratios[Math.floor(ratios.length * 0.1)] ?? 21,
      need: t.large ? 3 : 4.5,
      at: t.cls + (m ? "" : " COLOR? " + t.color),
    };
  });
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
  await page.waitForTimeout(1200);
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
  const body = await photo(colour);
  await page.route("https://images.unsplash.com/**", (route) =>
    route.fulfill({ contentType: "image/jpeg", body }),
  );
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

const failing = (measures: Measure[]) =>
  measures
    .filter(({ ratio, need }) => ratio < need)
    .map(
      ({ text, ratio, need }) => `${ratio.toFixed(2)} < ${need} « ${text} »`,
    );

const PHOTOS = [
  ["white", "#ffffff"],
  ["mid", "#808080"],
  ["black", "#000000"],
] as const;

describe.each(Object.keys(universes) as (keyof typeof universes)[])(
  "%s: every text reads where it is painted (point 130)",
  (id) => {
    it.each(PHOTOS)(
      "her page at 320 px, %s photos",
      async (tone, colour) => {
        const page = await opened(320, colour);
        for (const hostile of [false, true]) {
          const frame = await show(page, themed(id, hostile));
          const height = await frame.evaluate(
            () => document.documentElement.scrollHeight,
          );
          if (!hostile) await capture(page, `p130 ${id} ${tone}`);
          let measured = 0;
          for (let y = 0; y < height; y += 700) {
            await frame.evaluate((top) => window.scrollTo(0, top), y);
            await page.waitForTimeout(250);
            const measures = await measure(page, frame);
            measured += measures.length;
            expect(failing(measures), `hostile: ${hostile}, y ${y}`).toEqual(
              [],
            );
          }
          expect(measured).toBeGreaterThan(20);
        }
      },
      120_000,
    );

    it("her booking, hostile colours: chosen, focused, confirmed; its button is seen", async () => {
      const page = await opened(390, "#ffffff");
      const frame = await show(page, {
        ...themed(id, true),
        bookingFormat: "showcase",
      });
      const check = async (what: string) => {
        await page.waitForTimeout(700);
        expect(failing(await measure(page, frame)), what).toEqual([]);
      };
      await frame
        .locator("[data-header-action]")
        .getByRole("button", { name: /Réserver/ })
        .click();
      const sheet = frame.getByRole("dialog", { name: /chez/ });
      const service = sheet.getByRole("button", { name: /Rehaussement/ });
      await service.first().waitFor();
      await check("services");
      await service.first().click();
      await sheet
        .getByRole("heading", { name: "Choisissez un créneau" })
        .waitFor();
      await check("slots, the chosen day and view");
      await sheet.getByRole("button", { name: "Filtrer" }).click();
      await sheet.getByRole("button", { name: "Matin" }).click();
      await check("a filter chosen");
      await sheet.getByRole("button", { name: "Tout afficher" }).click();
      const slots = sheet.getByRole("list", { name: /^Créneaux du / });
      const next = sheet.getByRole("button", { name: /^Prochain créneau :/ });
      await slots.or(next).first().waitFor();
      if (await next.isVisible()) await next.click();
      await slots.waitFor();
      await slots.getByRole("button").first().click();
      await sheet.getByRole("heading", { name: "Vos coordonnées" }).waitFor();
      const go = sheet.getByRole("button", { name: "Continuer" });
      // The colour of what is behind it: outlined, still a button.
      expect(
        await go.evaluate((node) => getComputedStyle(node).boxShadow),
      ).toContain("inset");
      await go.scrollIntoViewIfNeeded();
      await capture(page, `p130 ${id} outlined button`);
      await go.click();
      await check("her mistakes");
      await sheet.getByLabel(/^Prénom/).fill("Inès");
      await sheet.getByLabel(/^Email/).fill("ines@client.test.local");
      await sheet.getByLabel(/^Email/).focus();
      await check("a field focused");
      await sheet.getByRole("button", { name: "Continuer" }).click();
      await check("review");
    }, 120_000);
  },
);
