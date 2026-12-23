import { expect, inject, it } from "vitest";
import { chromium } from "playwright";

it.skipIf(process.env.DASHBOARD_PREVIEW !== "1")(
  "keeps the same crystal surface from Clientes to Prestations and back",
  async () => {
    const browser = await chromium.launch({
      args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
    });
    try {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        reducedMotion: "no-preference",
      });
      const url = new URL("/apercu/dashboard", inject("e2e").appUrl);
      url.search = new URLSearchParams({
        apparence: "atelier.glass.standard.-.studio",
        fond: "universe",
        onglets: "wave",
        lumiere: "light",
        vue: "clientes",
        verre: JSON.stringify({
          material: "clear",
          transparency: 95,
          dateNavigation: "reel",
        }),
      }).toString();
      await page.route("**/*", (route) =>
        new URL(route.request().url()).origin === url.origin
          ? route.continue()
          : route.abort(),
      );
      // A test that waits for the canvas misses the flat frame on reload.
      // Keep scripts disabled for the whole first render, including reload.
      const initial = await browser.newPage({
        viewport: { width: 390, height: 844 },
        javaScriptEnabled: false,
        reducedMotion: "no-preference",
      });
      await initial.route("**/*", (route) =>
        new URL(route.request().url()).origin === url.origin
          ? route.continue()
          : route.abort(),
      );
      for (const view of ["clientes", "prestations"]) {
        const firstUrl = new URL(url);
        firstUrl.searchParams.set("vue", view);
        await initial.goto(firstUrl.href);
        await initial.reload();
        const card = initial
          .locator("section:has(>h1) > .glass-surface")
          .first();
        expect(await card.isVisible()).toBe(true);
        expect((await card.innerText()).trim()).not.toBe("");
        expect(
          await card.evaluate((el) => getComputedStyle(el).backdropFilter),
        ).toContain("#hg-liquid-card");
        expect(
          await initial.locator("#hg-liquid-card feImage").getAttribute("href"),
        ).toMatch(/^data:image\//);
      }
      await initial.emulateMedia({ reducedMotion: "reduce" });
      expect(
        await initial
          .locator("section:has(>h1) > .glass-surface")
          .first()
          .evaluate((el) => getComputedStyle(el).backdropFilter),
      ).toBe("none");
      await initial.close();

      // Observe real frames without pausing the browser or the renderer.
      await page.addInitScript(() => {
        const sample = () => {
          const card = document.querySelector(
            "section:has(>h1) > .glass-surface",
          );
          const canvas = card?.querySelector("[data-crystal=card] canvas");
          if (canvas?.closest("[data-glass-ready]")) return;
          if (card && canvas) {
            const opacity = Number(getComputedStyle(canvas).opacity);
            if (opacity > 0 && opacity < 1)
              performance.mark("card-blend", {
                detail: {
                  opacity,
                  content: getComputedStyle(card).opacity,
                  backdrop: getComputedStyle(card).backdropFilter,
                },
              });
          }
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
      await page.goto(url.href);
      const cards = page.locator("section:has(>h1) > .glass-surface");
      for (const [index, title] of [
        "Clientes",
        "Prestations",
        "Clientes",
      ].entries()) {
        if (index)
          await page
            .locator(".format-tabs")
            .getByText(title, { exact: true })
            .click();
        await page.getByRole("heading", { name: title, exact: true }).waitFor();
        await cards
          .first()
          .locator(":scope > [data-crystal=card][data-glass-ready] canvas")
          .waitFor();
        expect(
          await cards
            .first()
            .evaluate((el) => getComputedStyle(el).backdropFilter),
        ).toBe("none");
        if (index === 0) {
          const frames = await page.evaluate(() =>
            performance
              .getEntriesByName("card-blend")
              .map((entry) => (entry as PerformanceMark).detail),
          );
          expect(new Set(frames.map((f) => f.opacity)).size).toBeGreaterThan(2);
          for (const frame of frames) {
            expect(frame.content).toBe("1");
            expect(frame.backdrop).toContain("#hg-liquid-card");
          }
        }
        expect(await cards.count()).toBeGreaterThan(1);
        expect(
          await cards.evaluateAll((items) =>
            items.every((item) =>
              item.querySelector(":scope > [data-crystal=card]"),
            ),
          ),
        ).toBe(true);
        if (title === "Prestations") {
          await cards.first().click();
          await page.getByRole("dialog", { name: "Aperçu" }).waitFor();
          await page.keyboard.press("Escape");
          await page.getByRole("dialog").waitFor({ state: "detached" });
        }
      }
      // Sample the same card throughout a gesture. A frozen backdrop only
      // changes once scrolling stops, even though its host has moved.
      const samples = await cards
        .nth(2)
        .locator("[data-glass-ready] canvas")
        .evaluate(async (canvas: HTMLCanvasElement) => {
          const list = canvas.closest("section")!;
          const pictures = new Set<string>();
          for (let i = 0; i < 10; i++) {
            list.scrollTop += 5;
            await new Promise(requestAnimationFrame);
            pictures.add(canvas.toDataURL());
          }
          return pictures.size;
        });
      expect(samples).toBeGreaterThan(2);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page
        .locator("[data-crystal]")
        .first()
        .waitFor({ state: "detached" });
      expect(await cards.first().isVisible()).toBe(true);
      // The shell paints the wallpaper even before the first WebGL frame.
      // No card should repeat it when the fallback is visible.
      expect(
        await page
          .locator(".glass-ground")
          .evaluate((ground) => getComputedStyle(ground).backgroundImage),
      ).toContain("gradient");
      expect(
        await cards.evaluateAll((items) =>
          items.every(
            (item) =>
              getComputedStyle(item, "::before").backgroundImage === "none" &&
              getComputedStyle(item)
                .getPropertyValue("--liquid-fill")
                .trim() === "5%",
          ),
        ),
      ).toBe(true);
      await page.emulateMedia({
        reducedMotion: "reduce",
        forcedColors: "active",
      });
      expect(
        await cards
          .first()
          .evaluate((el) =>
            getComputedStyle(el).getPropertyValue("--liquid-fill").trim(),
          ),
      ).toBe("100%");
    } finally {
      await browser.close();
    }
  },
  120_000,
);

it.skipIf(process.env.DASHBOARD_PREVIEW !== "1")(
  "adds sample entries only in memory and keeps the agenda lens mounted",
  async () => {
    const browser = await chromium.launch({
      args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
    });
    try {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
      });
      const url = new URL("/apercu/dashboard", inject("e2e").appUrl);
      url.search = new URLSearchParams({
        apparence: "atelier.glass.standard.-.studio",
        fond: "universe",
        onglets: "rise",
        vue: "prestations",
        verre: JSON.stringify({ material: "clear", dateNavigation: "reel" }),
      }).toString();
      const writes: string[] = [];
      await page.route("**/*", (route) => {
        const request = route.request();
        if (request.method() === "POST" && !request.url().includes("/_next/"))
          writes.push(new URL(request.url()).pathname);
        return new URL(request.url()).origin === url.origin
          ? route.continue()
          : route.abort();
      });
      await page.goto(url.href);
      const nav = page.locator(".format-tabs");
      const dialog = page.getByRole("dialog");
      const submit = dialog.getByRole("button", { name: "Ajouter à l’aperçu" });
      await page
        .getByRole("button", { name: "Ajouter une prestation" })
        .click();
      const save = dialog.getByRole("button", { name: "Enregistrer" });
      await save.click();
      await dialog.getByText("Donne un nom à la prestation.").waitFor();
      await dialog.getByLabel("Nom").fill("Coupe démo");
      await dialog.getByLabel("Durée").fill("45");
      await dialog.getByLabel("Prix").fill("32,50");
      await save.click();
      const item = page.getByRole("button", {
        name: /45 min · 32,50.*Coupe démo/,
      });
      await item.waitFor();
      await nav.getByText("Clientes").click();
      await page.getByRole("button", { name: "Ajouter une cliente" }).click();
      await dialog.getByLabel("Prénom").fill("Démo Lucie");
      await submit.click();
      await page.getByRole("link", { name: /Démo Lucie/ }).waitFor();
      await nav.getByText("Prestations").click();
      await item.waitFor();
      await nav.getByText("Agenda").click();
      const strip = page.locator(".agenda-days[data-rolling]");
      const lens = strip.locator('[data-crystal="lens"] canvas');
      await lens.waitFor();
      const before = await lens.elementHandle();
      await strip.locator("[aria-pressed=true] + button").click();
      expect(
        await lens.evaluate((node, initial) => node === initial, before),
      ).toBe(true);
      for (let i = 0; i < 3; i++) {
        await nav.getByText("Plus").click();
        await dialog.waitFor();
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "detached" });
        expect(
          await page.evaluate(() => document.body.style.overflow),
        ).not.toBe("hidden");
      }
      await nav.getByText("Prestations").click();
      await item.waitFor();
      expect(writes).toEqual([]);
      await page.reload();
      await page
        .getByRole("button", { name: "Ajouter une prestation" })
        .waitFor();
      expect(await item.count()).toBe(0);
    } finally {
      await browser.close();
    }
  },
  120000,
);

it.skipIf(process.env.DASHBOARD_PREVIEW !== "1").each(["rise", "orbit"])(
  "keeps the %s contour, icon and label aligned across all five tabs",
  async (format) => {
    const browser = await chromium.launch({
      args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
    });
    try {
      const page = await browser.newPage({
        viewport: { width: 320, height: 800 },
        reducedMotion: "reduce",
      });
      const url = new URL("/apercu/dashboard", inject("e2e").appUrl);
      url.search = `apparence=atelier.glass.standard.b46a6c.ecrin&fond=universe&onglets=${format}&lumiere=dark&vue=apparence`;
      await page.goto(url.href);
      const nav = page.locator(`.format-tabs[data-format="${format}"]`);
      await nav.waitFor();
      await page.evaluate(() => document.fonts.ready);
      for (const index of [4, 0, 1, 2, 3]) {
        const tab = nav.locator(":scope > a, :scope > button").nth(index);
        if (index !== 4) await tab.press("Enter");
        await nav.locator("[data-selected]").and(tab).waitFor();
        // Chromium directs hit-testing to <html> during the route snapshot,
        // even with reduced motion. Check the actual tab once it is released.
        await page.waitForFunction(
          () => !document.documentElement.matches(":active-view-transition"),
        );
        const layout = await nav.evaluate((bar) => {
          const selected = bar.querySelector("[data-selected]")!;
          const sphere = bar.querySelector(".orbit-sphere");
          const icon = (sphere ?? selected)
            .querySelector("svg")!
            .getBoundingClientRect();
          const label = selected.querySelector("span")!.getBoundingClientRect();
          const lens = (
            sphere ?? bar.querySelector(".rise-lens")!
          ).getBoundingClientRect();
          const edge = bar.querySelector<SVGPathElement>(".rail-shell > path")!;
          const outline = bar.querySelector("clipPath path")!;
          const rail = bar.querySelector(".tab-base")!;
          const center = lens.left + lens.width / 2;
          const point = (y: number) =>
            new DOMPoint(center, y).matrixTransform(
              edge.getScreenCTM()!.inverse(),
            );
          return {
            aligned:
              Math.abs(lens.width - lens.height) < 1 &&
              Math.abs(
                selected.getBoundingClientRect().left +
                  selected.clientWidth / 2 -
                  center,
              ) < 1 &&
              Math.abs(icon.left + icon.width / 2 - center) < 1 &&
              Math.abs(
                icon.top + icon.height / 2 - lens.top - lens.height / 2,
              ) < 1,
            gap: label.top - lens.bottom,
            touchable: selected.contains(
              document.elementFromPoint(center, lens.top + 4),
            ),
            contour: sphere
              ? !edge.isPointInFill(point(lens.bottom + 2)) &&
                edge.isPointInFill(point(label.top))
              : edge.isPointInFill(point(lens.top - 2)),
            inside:
              lens.left >= bar.getBoundingClientRect().left &&
              lens.right <= bar.getBoundingClientRect().right,
            clipped:
              getComputedStyle(rail).clipPath.includes("-rail") &&
              outline.getAttribute("d") === edge.getAttribute("d"),
            visibleGlyphs: Array.from(
              bar.querySelectorAll(
                "a > svg, button > svg, .orbit-sphere > svg",
              ),
            ).filter((svg) => getComputedStyle(svg).opacity === "1").length,
            still: bar.getAnimations({ subtree: true }).length === 0,
          };
        });
        expect(layout).toMatchObject({
          aligned: true,
          inside: true,
          touchable: true,
          contour: true,
          clipped: true,
          visibleGlyphs: 5,
          still: true,
        });
        expect(layout.gap).toBeGreaterThan(0);
      }
      if (format === "orbit") {
        await page.emulateMedia({ reducedMotion: "no-preference" });
        const rail = nav.locator(".tab-base");
        await rail
          .locator("[data-crystal=rail][data-glass-ready] canvas")
          .waitFor();
        expect(
          await rail.evaluate((el) => getComputedStyle(el).backdropFilter),
        ).toBe("none");
      }
    } finally {
      await browser.close();
    }
  },
  90_000,
);
