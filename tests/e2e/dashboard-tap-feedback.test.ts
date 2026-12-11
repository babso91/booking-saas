import { afterAll, beforeAll, expect, it } from "vitest";
import type { Browser } from "playwright";
import { launchBrowser } from "./support/browser";
import { APP, professionalWithVisit, wear } from "./support/studio";

let browser: Browser;
beforeAll(async () => {
  browser = await launchBrowser();
});
afterAll(async () => {
  await browser?.close();
});

it.each([
  ["Classique", "atelier.light.standard.-.classique", false],
  ["Écrin", "atelier.glass.standard.-.ecrin", true],
] as const)(
  "acknowledges a tap while the next %s page is still loading",
  async (_universe, look, wave) => {
    const pro = await professionalWithVisit("Anaïs", "Camille");
    await wear(pro.browser, look);
    const context = await browser.newContext({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    });
    const destination = Promise.withResolvers<void>();
    try {
      await context.addCookies(
        [...pro.browser.cookies].map(([name, value]) => ({
          name,
          value,
          url: APP,
        })),
      );
      const page = await context.newPage();
      if (wave) {
        await page.goto(APP + "/app/settings/appearance");
        await page
          .locator('input[name="navigation"][value="wave"]')
          .locator("..")
          .click();
        await expect
          .poll(() => page.locator(".format-tabs").getAttribute("data-format"))
          .toBe("wave");
        await expect
          .poll(() => page.getByText("Enregistrement…").count())
          .toBe(0);
      }
      await page.goto(APP + "/app", { waitUntil: "networkidle" });
      await page.route(
        (url) => url.pathname === "/app/clients",
        async (route) => {
          if (route.request().headers().rsc === "1") {
            await destination.promise;
          }
          await route.continue();
        },
      );
      const nav = page.getByRole("navigation", {
        name: "Navigation principale",
      });
      const clients = nav.getByRole("link", { name: "Clientes", exact: true });
      const agenda = nav.getByRole("link", { name: "Agenda", exact: true });
      const feedback = clients.locator("[data-room-feedback]");
      const opacity = () =>
        feedback.evaluate((element) => getComputedStyle(element).opacity);
      const bounds = await clients.boundingBox();
      if (!bounds) throw new Error("Missing touch target");
      const cdp = await context.newCDPSession(page);
      const touchStart = () =>
        cdp.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [
            { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 },
          ],
        });

      await touchStart();
      await expect.poll(opacity).toBe("1");
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchCancel",
        touchPoints: [],
      });
      await expect.poll(opacity).toBe("0");
      expect(await feedback.getAttribute("data-pending")).toBeNull();

      await touchStart();
      await expect.poll(opacity).toBe("1");
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await expect.poll(() => feedback.getAttribute("data-pending")).toBe("");
      expect(await opacity()).toBe("1");
      expect(await agenda.getAttribute("aria-current")).toBe("page");
      expect(await clients.getAttribute("aria-current")).toBeNull();

      destination.resolve();
      await page.waitForURL((url) => url.pathname === "/app/clients");
      expect(await clients.getAttribute("aria-current")).toBe("page");
      expect(await feedback.getAttribute("data-pending")).toBeNull();
      expect(await opacity()).toBe("0");
    } finally {
      destination.resolve();
      await context.close();
    }
  },
);
