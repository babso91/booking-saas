import sharp from "sharp";
import { expect, it } from "vitest";
import { launchBrowser } from "./support/browser";
import { APP, db, professionalWithVisit, wear } from "./support/studio";

it.skipIf(process.env.DASHBOARD_PREVIEW !== "1")(
  "opens the file picker and replaces a Glass wallpaper without moving the dashboard viewport",
  async () => {
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({
        viewport: { width: 732, height: 854 },
      });
      await page.goto(
        APP +
          "/apercu/dashboard?vue=apparence&onglets=wave&apparence=atelier.glass.standard.-.studio&lumiere=dark",
      );
      const shell = page.locator(".glass-ground");
      const pane = page.locator('[data-room="appearance"] .overflow-y-auto');
      const thumbnail = page.getByAltText("Aperçu de ta photo de fond");
      const files = await Promise.all(
        ["#bb2580", "#129ac0"].map(async (background, index) => ({
          name: `fond-${index}.png`,
          mimeType: "image/png",
          buffer: await sharp({
            create: { width: 480, height: 640, channels: 3, background },
          })
            .png()
            .toBuffer(),
        })),
      );
      const viewport = () =>
        shell.evaluate((el) => ({
          top: el.getBoundingClientRect().top,
          rootScroll: window.scrollY,
          bottom: el.getBoundingClientRect().bottom,
          height: window.innerHeight,
        }));

      let previousImage: string | null = null;
      for (const [index, file] of files.entries()) {
        const label = index ? "Remplacer la photo" : "Choisir une photo";
        const control = page.locator("label").filter({ hasText: label });
        await control.scrollIntoViewIfNeeded();
        const scroll = await pane.evaluate((el) => el.scrollTop);
        expect(scroll).toBeGreaterThan(0);

        const opening = page.waitForEvent("filechooser");
        await control.click();
        const picker = await opening;
        const opened = await viewport();
        expect(opened).toMatchObject({ top: 0, rootScroll: 0 });
        expect(opened.bottom).toBe(opened.height);
        await picker.setFiles(file);

        await expect
          .poll(() => thumbnail.getAttribute("src"))
          .not.toBe(previousImage);
        await page.locator("html[data-theme-reveal]").waitFor({
          state: "detached",
        });
        const currentImage = await thumbnail.getAttribute("src");
        expect(currentImage).toMatch(/^blob:/);
        expect(
          await shell.evaluate((el) => getComputedStyle(el).backgroundImage),
        ).toContain(currentImage);
        expect(await viewport()).toEqual(opened);
        expect(await pane.evaluate((el) => el.scrollTop)).toBe(scroll);
        previousImage = currentImage;
      }
    } finally {
      await browser.close();
    }
  },
);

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

    const outsider = await professionalWithVisit("Mélanie", "Camille");
    const headers = {
      cookie: outsider.browser.header(),
      "X-Higani-Membership": logoUrl.searchParams.get("membre")!,
    };
    for (const url of [logoUrl, wallpaperUrl]) {
      expect((await fetch(url, { headers })).status).toBe(404);
      expect((await fetch(url, { headers, method: "DELETE" })).status).toBe(
        403,
      );
    }
    const logoPath = `${professional.businessId}/logo.webp`;
    const direct = await professional.browser
      .supabase()
      .storage.from("dashboard-media")
      .download(logoPath);
    expect(direct.error).not.toBeNull();
    const directWrite = await outsider.browser
      .supabase()
      .storage.from("dashboard-media")
      .upload(logoPath, file.buffer, {
        contentType: "image/webp",
        upsert: true,
      });
    expect(directWrite.error).not.toBeNull();

    await db.query(
      "delete from public.business_members where business_id = $1",
      [outsider.businessId],
    );
    const {
      rows: [practitioner],
    } = await db.query<{ id: string }>(
      "insert into public.business_members (business_id, user_id, role) values ($1, $2, 'practitioner') returning id",
      [professional.businessId, outsider.browser.member!.userId],
    );
    const memberHeaders = {
      ...headers,
      "X-Higani-Membership": practitioner!.id,
    };
    const teamLogo = new URL(logoUrl);
    const privateWallpaper = new URL(wallpaperUrl);
    teamLogo.searchParams.set("membre", practitioner!.id);
    privateWallpaper.searchParams.set("membre", practitioner!.id);
    expect((await fetch(teamLogo, { headers: memberHeaders })).status).toBe(
      200,
    );
    expect(
      (await fetch(teamLogo, { method: "DELETE", headers: memberHeaders }))
        .status,
    ).toBe(403);
    expect(
      (await fetch(privateWallpaper, { headers: memberHeaders })).status,
    ).toBe(404);
    expect((await page.request.get(wallpaperUrl.href)).status()).toBe(200);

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
