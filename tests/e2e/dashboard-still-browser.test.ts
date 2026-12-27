import { expect, it } from "vitest";

import { sectionHref } from "@/features/dashboard/sections";

import { hydrated, look, signedInPage } from "./support/ecrin";
import { APP, professionalWithVisit } from "./support/studio";

// Only the inside of a page scrolls. A hidden control hanging below it made
// the whole screen slide into the void when a colour was chosen.

it("choosing a colour far down leaves the screen in place, and no room hangs below it", async () => {
  const { browser } = await professionalWithVisit("Noor", "Sacha");
  const { page, errors } = await signedInPage(browser, {
    phone: true,
    width: 384,
    height: 670,
    appearance: look("ecrin"),
  });
  const below = () =>
    page.evaluate(() => {
      const { scrollTop, scrollHeight, clientHeight } =
        document.documentElement;
      return { scrollTop, below: scrollHeight - clientHeight };
    });

  await page.goto(APP + sectionHref.appearance);
  const lilac = page.getByRole("radio", { name: "Lilas" });
  await hydrated(lilac);
  await page.locator("label", { hasText: "Lilas" }).tap();
  await expect.poll(() => lilac.isChecked()).toBe(true);
  expect(await below()).toEqual({ scrollTop: 0, below: 0 });
  expect(await page.getByRole("banner").first().isVisible()).toBe(true);

  for (const [section, href] of Object.entries(sectionHref)) {
    // The studio and the plan are pages of their own, outside this frame.
    if (section === "site" || section === "subscription") continue;
    await page.goto(APP + href);
    await page.locator("[data-room]").waitFor();
    await page.waitForLoadState("networkidle");
    expect(await below(), section).toEqual({ scrollTop: 0, below: 0 });
  }
  expect(errors).toEqual([]);
});
