import sharp from "sharp";
import { expect, it } from "vitest";
import { launchBrowser } from "./support/browser";
import { APP, professionalWithVisit, wear } from "./support/studio";

it("saves a private Glass wallpaper and a dashboard logo, then removes them", async () => {
  const professional = await professionalWithVisit("Soline", "Lina");
  await wear(professional.browser, "atelier.glass.standard.-.studio");
  const image = await sharp({
    create: { width: 480, height: 320, channels: 4, background: "#8f4172" },
  })
    .png()
    .toBuffer();
  const file = { name: "image.png", mimeType: "image/png", buffer: image };
  const browser = await launchBrowser();
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    await context.addCookies(
      [...professional.browser.cookies].map(([name, value]) => ({
        name,
        value,
        url: APP,
      })),
    );
    const page = await context.newPage();
    await page.goto(APP + "/app/settings/appearance");

    await page.getByLabel("Choisir un logo").setInputFiles(file);
    const logo = page.locator("header [data-dashboard-logo]");
    await logo.waitFor();
    const logoUrl = new URL((await logo.getAttribute("src"))!, APP);
    const data = await page.request.get(logoUrl.href);
    expect(data.status()).toBe(200);
    expect(data.headers()["content-type"]).toBe("image/webp");
    expect(data.headers()["cache-control"]).toBe("no-store");

    const savedFinish = page.waitForResponse(
      (response) => !!response.request().headers()["next-action"],
    );
    await page.getByLabel("Choisir une photo").setInputFiles(file);
    await page.locator("html[data-glass][data-scenery=photo]").waitFor();
    await savedFinish;
    const wallpaperUrl = new URL(
      (await page
        .getByAltText("Aperçu de ta photo de fond")
        .getAttribute("src"))!,
      APP,
    );
    expect((await fetch(wallpaperUrl)).status).toBe(404);
    const staleMembership = new URL(wallpaperUrl);
    staleMembership.searchParams.set("membre", crypto.randomUUID());
    expect((await page.request.get(staleMembership.href)).status()).toBe(404);

    await page.reload();
    await page.locator("html[data-glass][data-scenery=photo]").waitFor();
    await logo.waitFor();
    expect(
      await page
        .locator(".glass-ground")
        .evaluate((el) => getComputedStyle(el).backgroundImage),
    ).toContain("/api/dashboard/media/wallpaper");

    const badImage = await page.request.post(logoUrl.href, {
      headers: {
        "X-Higani-Membership": logoUrl.searchParams.get("membre")!,
      },
      data: Buffer.from("pas une image"),
    });
    expect(badImage.status()).toBe(422);
    expect((await page.request.get(logoUrl.href)).status()).toBe(200);

    await page
      .locator('input[name="mode"][value="light"]')
      .locator("..")
      .click();
    await page.locator("html[data-glass]").waitFor({ state: "detached" });
    await logo.waitFor();
    expect(
      await page
        .locator(".glass-ground")
        .evaluate((el) => getComputedStyle(el).backgroundImage),
    ).toBe("none");

    await page
      .locator('input[name="mode"][value="glass"]')
      .locator("..")
      .click();
    await page.locator("html[data-glass][data-scenery=photo]").waitFor();
    await page.getByRole("button", { name: "Retirer la photo" }).click();
    await page.locator("html[data-glass][data-scenery=plain]").waitFor();
    expect((await page.request.get(wallpaperUrl.href)).status()).toBe(404);
    await page.getByRole("button", { name: "Retirer le logo" }).click();
    await logo.waitFor({ state: "detached" });
    expect((await page.request.get(logoUrl.href)).status()).toBe(404);
  } finally {
    await browser.close();
  }
});
