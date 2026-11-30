import { expect, it } from "vitest";
import { launchBrowser } from "./support/browser";
import { APP } from "./support/studio";

const preview =
  APP +
  "/apercu/dashboard?vue=apparence&onglets=wave&apparence=atelier.glass.standard.-.";
const themes = ["classique", "studio", "carnet", "ecrin"];
const pulling = (edge: string) => `[data-scroll-pull="${edge}"]`;

it.skipIf(process.env.DASHBOARD_PREVIEW !== "1")(
  "keeps the dark Glass wallpaper and dock still when scrolling past either end in all four universes",
  async () => {
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({
        viewport: { width: 430, height: 820 },
      });
      for (const theme of themes) {
        await page.goto(preview + theme + "&lumiere=dark");
        await page
          .getByLabel("Choisir une photo")
          .setInputFiles("src/features/appearance/studio-window.webp");
        await page.locator("html[data-scenery=photo]").waitFor();
        await page
          .locator("html[data-theme-reveal]")
          .waitFor({ state: "detached" });
        const shell = page.locator(".glass-ground");
        const nav = page.locator(".format-tabs");
        const wallpaper = await shell.evaluate(
          (el) => getComputedStyle(el).backgroundImage,
        );
        expect(wallpaper).toContain("blob:");
        expect(
          await shell.evaluate(
            (el) => getComputedStyle(el).backgroundAttachment,
          ),
        ).toMatch(/^scroll(, scroll)*$/);
        const position = await nav.boundingBox();
        const pane = page.locator('[data-room="appearance"] .overflow-y-auto');
        const box = (await pane.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);

        await page.mouse.wheel(0, -100);
        await pane.and(page.locator(pulling("top"))).waitFor();
        expect(await pane.evaluate((el) => el.scrollTop)).toBe(0);
        expect((await pane.boundingBox())!.y).toBeGreaterThan(box.y);
        await page.locator(pulling("top")).waitFor({ state: "detached" });

        await page.mouse.wheel(0, 350);
        await expect
          .poll(() => pane.evaluate((el) => el.scrollTop))
          .toBeGreaterThan(0);
        expect(await pane.getAttribute("data-scroll-pull")).toBeNull();

        await pane.evaluate((el) => {
          el.scrollTop = el.scrollHeight;
        });
        await page.mouse.wheel(0, 100);
        await pane.and(page.locator(pulling("bottom"))).waitFor();
        expect((await pane.boundingBox())!.height).toBeLessThan(box.height);
        await page.locator(pulling("bottom")).waitFor({ state: "detached" });
        expect(await pane.boundingBox()).toEqual(box);
        expect(await nav.boundingBox()).toEqual(position);
        expect(
          await shell.evaluate((el) => getComputedStyle(el).backgroundImage),
        ).toBe(wallpaper);
        expect(await page.evaluate(() => scrollY)).toBe(0);
      }
    } finally {
      await browser.close();
    }
  },
);

it.skipIf(process.env.DASHBOARD_PREVIEW !== "1")(
  "resists a touch gesture at the edge, then returns and respects reduced motion",
  async () => {
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({
        viewport: { width: 390, height: 780 },
        hasTouch: true,
        isMobile: true,
      });
      await page.goto(preview + "carnet");
      await page.locator('html[data-style="carnet"]').waitFor();
      const touch = await page.context().newCDPSession(page);
      const x = 175;
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y: 260 }],
      });
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y: 350 }],
      });
      await page.locator(pulling("top")).waitFor();
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await page.locator(pulling("top")).waitFor({ state: "detached" });

      await page.emulateMedia({ reducedMotion: "reduce" });
      const pane = page.locator('[data-room="appearance"] .overflow-y-auto');
      await page.mouse.move(x, 350);
      await page.mouse.wheel(0, 200);
      await expect
        .poll(() => pane.evaluate((el) => el.scrollTop))
        .toBeGreaterThan(0);
      await page.mouse.wheel(0, -10_000);
      await expect.poll(() => pane.evaluate((el) => el.scrollTop)).toBe(0);
      await page.mouse.wheel(0, -200);
      await page.evaluate(() => new Promise(requestAnimationFrame));
      expect(await pane.getAttribute("data-scroll-pull")).toBeNull();
      expect(await pane.evaluate((el) => getComputedStyle(el).scale)).toBe(
        "none",
      );
      expect(await page.evaluate(() => scrollY)).toBe(0);
    } finally {
      await browser.close();
    }
  },
);
