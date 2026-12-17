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
