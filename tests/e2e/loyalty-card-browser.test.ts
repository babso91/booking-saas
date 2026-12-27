import sharp from "sharp";
import type { Browser as Chromium } from "playwright";
import { afterAll, beforeAll, expect, inject, it } from "vitest";

import { launchBrowser, newProfile, signIn } from "./support/browser";
import { capture } from "./support/capture";
import {
  expectAccessible,
  hydrated,
  noSideScroll,
  signedInPage,
} from "./support/ecrin";
import { startIngress } from "./support/hub-ingress";
import { APP, db, professionalWithVisit } from "./support/studio";

// The loyalty card, from the workshop to the customer's space, with the real
// PostgreSQL and the real photo storage.

const { mailpitUrl, hubProxySecret } = inject("e2e");
let chrome: Chromium;
let ingress: Awaited<ReturnType<typeof startIngress>>;
beforeAll(async () => {
  ingress = await startIngress(hubProxySecret);
  chrome = await launchBrowser();
});
afterAll(async () => {
  await chrome?.close();
  await ingress?.stop();
});

const PHONE = { phone: true, width: 390, height: 844 } as const;

it("makes her card with her logo, and the customer holds it", async () => {
  const { browser, businessId, appointmentId, clientEmail } =
    await professionalWithVisit("Noor", "Sacha");
  const { rows } = await db.query<{ client: string }>(
    "select client_id as client from public.appointments where id = $1",
    [appointmentId],
  );
  const opened = await browser.supabase().rpc("client_hub_set_access", {
    p_business_id: businessId,
    p_client_id: rows[0]!.client,
    p_granted: true,
  });
  expect(opened.error).toBeNull();

  const { page, errors } = await signedInPage(browser, PHONE);
  await page.goto(`${APP}/app/loyalty`);
  const open = page.getByRole("button", { name: "Personnaliser ma carte" });
  await (await hydrated(open)).click();
  const workshop = page.getByRole("dialog");
  await workshop.getByRole("button", { name: "Encre" }).click();
  await workshop.getByRole("tab", { name: "Nom" }).click();
  // A mark on a plain ground: the ground is taken off before it is sent.
  const mark = await sharp({
    create: { width: 300, height: 200, channels: 3, background: "#ffffff" },
  })
    .composite([
      {
        input: Buffer.from(
          '<svg width="300" height="200"><circle cx="150" cy="100" r="70" fill="#0f766e"/></svg>',
        ),
      },
    ])
    .png()
    .toBuffer();
  await workshop
    .locator("input[type=file]")
    .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: mark });
  await workshop.getByRole("button", { name: "Retirer le fond" }).waitFor();
  expect(await noSideScroll(page)).toBe(true);
  await expectAccessible(page, "atelier de la carte");
  await capture(page, "atelier de la carte");
  await workshop.getByRole("button", { name: "Enregistrer" }).click();
  await page.getByText("C’est enregistré : ta carte est en place.").waitFor();
  await expectAccessible(page, "fidélité avec sa carte");

  // Read again from the server: the same card, with its logo.
  await page.reload();
  await page.getByRole("button", { name: "Modifier ma carte" }).waitFor();
  await page.getByRole("button", { name: /^Carte de fidélité/ }).waitFor();

  const context = await newProfile(chrome);
  const tab = await context.newPage();
  await tab.setViewportSize(PHONE);
  const tabErrors: string[] = [];
  tab.on("pageerror", (error) => tabErrors.push(error.message));
  await tab.goto("/espace/connexion");
  await signIn(tab, mailpitUrl, clientEmail);
  const logo = tab.waitForResponse(/\/loyalty\/card\/logo$/);
  await tab.goto(`/espace/${businessId}/fidelite`);
  expect((await logo).status()).toBe(200);
  const card = tab.getByRole("button", {
    name: /^Carte de fidélité .*, Sacha\. 0 point\./,
  });
  await card.waitFor();
  await card.press("Enter");
  await tab.getByRole("button", { name: /^Dos de la carte/ }).waitFor();
  expect(await noSideScroll(tab)).toBe(true);
  await expectAccessible(tab, "carte côté client");
  await capture(tab, "carte côté client");
  await tab.goto("/espace");
  await tab.getByRole("link", { name: /^Ma fidélité chez/ }).waitFor();
  await expectAccessible(tab, "accueil côté client");
  await capture(tab, "accueil côté client");
  expect([...errors, ...tabErrors]).toEqual([]);
});
