import { mkdirSync } from "node:fs";
import { expect, it, inject } from "vitest";
import { devices, webkit } from "playwright";
import { launchBrowser } from "./support/browser";

it.skipIf(process.env.DASHBOARD_PREVIEW !== "1")(
  "previews the optical dock on demand and keeps navigation usable in both finishes",
  async () => {
    const browser = process.env.HIGANI_TEST_WEBKIT
      ? await webkit.launch()
      : await launchBrowser();
    try {
      const url = inject("e2e").appUrl + "/apercu/studio/aujourdhui";
      for (const width of [390, 1280]) {
        const context = await browser.newContext({
          ...(process.env.HIGANI_TEST_WEBKIT && width === 390
            ? devices["iPhone 13"]
            : {}),
          viewport: { width, height: width === 390 ? 844 : 800 },
          hasTouch: width === 390,
        });
        const page = await context.newPage();
        await page.goto(url);
        expect(
          await page.getByRole("button", { name: "Réfraction" }).count(),
        ).toBe(0);
        await page.goto(url + "?verre=1");
        const toggle = page.getByRole("button", { name: "Réfraction" });
        await toggle.waitFor();
        await page.getByText("Bonjour Maëlys.", { exact: true }).waitFor();
        expect(
          await page
            .locator("nav.glass-studio-dock a:visible")
            .first()
            .getAttribute("aria-current"),
        ).toBe("page");
        const lens = page.locator("svg g[clip-path] use[filter]");
        expect(await lens.count()).toBe(1);
        const out = process.env.HIGANI_BRIEF_PROOFS;
        if (out) {
          mkdirSync(out, { recursive: true });
          const prefix = out + "/" + browser.browserType().name() + "-" + width;
          await page.screenshot({ path: prefix + "-accueil.png" });
          const dock = page.locator("nav.glass-studio-dock");
          await dock.screenshot({ path: prefix + "-verre.png" });
          // Optical control: same geometry, scrim, text and lighting, with zero displacement.
          await page
            .locator("feDisplacementMap")
            .evaluate((n) => n.setAttribute("scale", "0"));
          await dock.screenshot({ path: prefix + "-temoin.png" });
          await page
            .locator("feDisplacementMap")
            .evaluate((n) => n.setAttribute("scale", "30"));
        }
        await page.getByRole("button", { name: "Flou", exact: true }).focus();
        await page.keyboard.press("Enter");
        expect(await toggle.getAttribute("aria-pressed")).toBe("false");
        expect(await lens.getAttribute("filter")).toContain("-blur)");
        if (out) {
          await page.locator("nav.glass-studio-dock").screenshot({
            path:
              out +
              "/" +
              browser.browserType().name() +
              "-" +
              width +
              "-flou.png",
          });
        }
        await toggle.click();
        expect(await lens.count()).toBe(1);
        const pattern = page.getByRole("slider", { name: "Motif" });
        await pattern.focus();
        await page.keyboard.press("ArrowRight");
        expect(await pattern.inputValue()).toBe("1");
        await context.close();
      }
    } finally {
      await browser.close();
    }
  },
  60000,
);
