import { mkdirSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Browser, Page } from "playwright";
import { APP, professionalWithVisit, wear } from "./support/studio";
import { launchBrowser } from "./support/browser";

declare global {
  interface Window {
    roomMotion?: Set<string>;
  }
}

let browser: Browser;
beforeAll(async () => {
  browser = await launchBrowser();
});
afterAll(async () => {
  await browser?.close();
});

async function sampleRoomMotion(page: Page) {
  await page.evaluate(() => {
    const samples = new Set<string>();
    window.roomMotion = samples;
    const end = performance.now() + 3500;
    function sample() {
      for (const animation of document.getAnimations()) {
        if (animation.id === "pro-room-indicator") {
          samples.add(animation.id);
        } else if (
          animation instanceof CSSAnimation &&
          Number(animation.effect?.getTiming().duration) > 0 &&
          animation.animationName.includes("pro-room")
        )
          samples.add(animation.animationName);
      }
      if (performance.now() < end && window.roomMotion === samples)
        requestAnimationFrame(sample);
    }
    sample();
  });
}

for (const style of ["studio", "classique", "carnet", "ecrin"]) {
  it(
    style + " keeps the selected month across both rooms on phone and desktop",
    async () => {
      const pro = await professionalWithVisit("Alma", "Lina");
      await wear(pro.browser, "atelier.light.standard.-." + style);
      for (const width of [390, 1280]) {
        const height = width === 390 ? 844 : 800;
        const record = process.env.HIGANI_NAV_PROOFS;
        const context = await browser.newContext({
          viewport: { width, height },
          hasTouch: width === 390,
          ...(record && style === "studio"
            ? { recordVideo: { dir: record, size: { width, height } } }
            : {}),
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
          await page.goto(APP + "/app");
          const link = (name: string) =>
            page
              .getByRole("link", { name, exact: true })
              .and(page.locator("[data-room-link]:visible"));
          const today = link("Aujourd’hui"),
            agenda = link("Agenda");
          await page.getByRole("button", { name: "Mois", exact: true }).click();
          await page.getByRole("button", { name: "Mois suivant" }).click();
          const heading = page.locator("main h1:visible").first();
          const month = await heading.innerText();
          if (record && style === "studio") await page.waitForTimeout(500);
          await sampleRoomMotion(page);
          await today.focus();
          await page.keyboard.press("Enter");
          await page.waitForSelector(
            "[data-room-link][aria-current=page]:visible >> text=Aujourd’hui",
          );
          expect(await today.getAttribute("aria-current")).toBe("page");
          await page
            .getByRole("region", { name: "Ta journée en bref" })
            .waitFor();
          await page
            .waitForFunction(
              () =>
                window.roomMotion?.has("pro-room-arrive") &&
                window.roomMotion?.has("pro-room-indicator"),
              undefined,
              { timeout: 2500 },
            )
            .catch(async (cause) => {
              const seen = await page.evaluate(() => [
                ...(window.roomMotion ?? []),
              ]);
              throw new Error(
                style + " " + width + "px movement: " + seen.join(", "),
                { cause },
              );
            });
          if (record && style === "studio") await page.waitForTimeout(550);
          await agenda.click();
          await page.getByRole("button", { name: "Mois suivant" }).waitFor();
          expect(await heading.innerText()).toBe(month);
          if (record && style === "studio") await page.waitForTimeout(500);
          await page.goBack();
          await today.and(page.locator("[aria-current=page]")).waitFor();
          await page.emulateMedia({ reducedMotion: "reduce" });
          await page.waitForFunction(
            () =>
              !document.documentElement
                .getAnimations({ subtree: true })
                .some(
                  (a) =>
                    a.id === "pro-room-indicator" ||
                    (a instanceof CSSAnimation &&
                      a.animationName.includes("pro-room")),
                ),
          );
          await sampleRoomMotion(page);
          await page.goForward();
          await agenda.and(page.locator("[aria-current=page]")).waitFor();
          await page.getByRole("button", { name: "Mois suivant" }).waitFor();
          expect(await heading.innerText()).toBe(month);
          await page.evaluate(
            () =>
              new Promise<void>((resolve) =>
                requestAnimationFrame(() =>
                  requestAnimationFrame(() => resolve()),
                ),
              ),
          );
          expect(
            await page.evaluate(() => [...(window.roomMotion ?? [])]),
          ).toEqual([]);
          if (record && style === "studio") {
            mkdirSync(record, { recursive: true });
            await page.screenshot({
              path: record + "/agenda-" + width + ".png",
            });
            const video = page.video();
            await context.close();
            await video?.saveAs(record + "/navigation-" + width + ".webm");
          }
        } finally {
          await context.close();
        }
      }
    },
    120000,
  );
}
