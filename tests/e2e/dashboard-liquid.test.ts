import { afterAll, beforeAll, expect, it } from "vitest";
import type { Browser, Page } from "playwright";
import { APP, professionalWithVisit, wear } from "./support/studio";
import { launchBrowser } from "./support/browser";

let browser: Browser;
beforeAll(async () => {
  browser = await launchBrowser();
});
afterAll(async () => {
  await browser?.close();
});

async function select(page: Page, group: string, value: string) {
  const option = page.locator(
    'input[name="' + group + '"][value="' + value + '"]',
  );
  await option.locator("..").click();
}

it("retains glass, colour and navigation for a professional after a reload, with keyboard and reduced motion", async () => {
  const pro = await professionalWithVisit("Soline", "Lina");
  await wear(pro.browser, "atelier.glass.standard.c9384b.studio");
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  try {
    await context.addCookies(
      [...pro.browser.cookies].map(([name, value]) => ({
        name,
        value,
        url: APP,
      })),
    );
    const page = await context.newPage();
    await page.goto(APP + "/app/settings/appearance");
    await select(page, "lighting", "dark");
    await select(page, "backdrop", "universe");
    await select(page, "navigation", "beam");
    await page.waitForFunction(
      () =>
        document.querySelector(".format-tabs[data-format=beam]") &&
        ![...document.querySelectorAll('[role="status"]')].some((el) =>
          el.textContent?.includes("Enregistrement…"),
        ),
    );
    await page.reload();
    const nav = page.getByRole("navigation", { name: "Navigation principale" });
    await nav.locator('[href="/app"]').focus();
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => url.pathname === "/app");
    await page.waitForSelector(
      "html[data-glass][data-tabs=beam][data-scenery=universe]",
    );
    expect(
      await nav
        .getByRole("link", { name: "Agenda", exact: true })
        .getAttribute("aria-current"),
    ).toBe("page");
    expect(
      await page
        .locator("html")
        .evaluate((el) => getComputedStyle(el).colorScheme),
    ).toBe("dark");
    expect(
      await page
        .locator("html")
        .evaluate((el) =>
          getComputedStyle(el)
            .getPropertyValue("--glass-tint")
            .trim()
            .toUpperCase(),
        ),
    ).toBe("#C9384B");
    await nav.getByRole("button", { name: "Plus" }).focus();
    await page.keyboard.press("Enter");
    const panel = page.getByRole("dialog");
    await panel.waitFor();
    expect(
      await panel.evaluate((el) => el.hasAttribute("data-from-control")),
    ).toBe(false);
    await page.keyboard.press("Escape");
    await panel.waitFor({ state: "detached" });
    expect(
      await nav
        .getByRole("button", { name: "Plus" })
        .evaluate((el) => document.activeElement === el),
    ).toBe(true);
    await page.goBack();
    await page.waitForURL(/settings\/appearance/);
  } finally {
    await context.close();
  }
}, 60000);

it.skipIf(process.env.DASHBOARD_PREVIEW !== "1")(
  "lets an anonymous visitor compare every universe and tab shape in the connected preview",
  async () => {
    const page = await browser.newPage({
      viewport: { width: 375, height: 812 },
    });
    try {
      await page.goto(APP + "/apercu/dashboard?vue=apparence");
      for (const variant of ["wave", "beam", "rise", "orbit"]) {
        await select(page, "navigation", variant);
        expect(
          await page.locator(".format-tabs").getAttribute("data-format"),
        ).toBe(variant);
      }
      for (const style of ["classique", "carnet", "ecrin", "studio"]) {
        await select(page, "style", style);
        const nav = page.locator(".format-tabs");
        await nav.getByRole("link", { name: "Aujourd’hui" }).click();
        await page
          .getByRole("region", { name: "Ta journée en bref" })
          .waitFor();
        if (style === "studio") {
          await page
            .getByRole("link", { name: "Voir le rendez-vous", exact: true })
            .click();
          await page.getByRole("dialog", { name: "Rendez-vous" }).waitFor();
          await page.goBack();
          await page
            .getByRole("region", { name: "Ta journée en bref" })
            .waitFor();
        }
        await nav.getByRole("link", { name: "Agenda", exact: true }).click();
        await page.waitForURL(/vue=agenda/);
        await nav.getByRole("button", { name: "Plus" }).click();
        const sheet = page.getByRole("dialog");
        await sheet.waitFor();
        expect(await sheet.getAttribute("data-from-control")).toBe("");
        await sheet.getByRole("link", { name: "Apparence" }).click();
        await page.getByRole("heading", { name: "Apparence" }).waitFor();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
      }
      await select(page, "navigation", "original");
      await page
        .getByRole("navigation", { name: "Navigation principale" })
        .getByRole("link", { name: "Agenda", exact: true })
        .click();
      await page.waitForURL(/vue=agenda/);
      await page.goBack();
      await page.waitForURL(/vue=apparence/);
      await page.reload();
      expect(
        await page
          .locator("input[name=navigation][value=original]")
          .isChecked(),
      ).toBe(true);
    } finally {
      await page.close();
    }
  },
  60000,
);
