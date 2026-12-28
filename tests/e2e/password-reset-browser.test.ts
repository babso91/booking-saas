import { expect, inject, it } from "vitest";

import { signedInPage } from "./support/ecrin";
import { APP, Browser, db, professionalWithVisit } from "./support/studio";

// A forgotten password, for real: the link asked for on one device, opened
// from the email on another (docs/AUTH_ONBOARDING_CONTRACT.md).

const { mailpitUrl } = inject("e2e");
const NEW_PASSWORD = "a-brand-new-password-42";

/** The link of the only email sent to `address`. */
async function linkFor(address: string) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const { messages } = (await fetch(
      `${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`,
    ).then((response) => response.json())) as { messages: { ID: string }[] };
    if (messages[0]) {
      const { HTML } = (await fetch(
        `${mailpitUrl}/api/v1/message/${messages[0].ID}`,
      ).then((response) => response.json())) as { HTML: string };
      return /href="([^"]+)"/.exec(HTML)![1]!.replaceAll("&amp;", "&");
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Nothing was emailed to ${address}`);
}

const newDevice = () => signedInPage(new Browser(), { appearance: null });

it("asked for on one device, chosen on another: she is in, the others are out", async () => {
  const pro = await professionalWithVisit("Nour", "Lou");
  const { rows } = await db.query<{ email: string }>(
    "select email from auth.users where id = $1",
    [pro.browser.member!.userId],
  );
  const email = rows[0]!.email;
  expect((await pro.browser.get("/app")).status).toBe(200);

  const asking = await newDevice();
  await asking.page.goto(`${APP}/login`);
  await asking.page.getByLabel("Email").fill(email);
  await asking.page.getByRole("button", { name: /oublié/ }).click();
  await asking.page.getByRole("button", { name: "M’envoyer le lien" }).click();
  await asking.page.getByText(/Si un compte existe pour/).waitFor();
  expect(asking.errors).toEqual([]);
  await asking.page.close();

  const link = await linkFor(email);
  // A mail robot opens it first: nothing is spent.
  await new Browser().get(new URL(link).pathname);

  const { page, errors } = await newDevice();
  await page.goto(link);
  await page
    .getByLabel("Nouveau mot de passe", { exact: true })
    .fill(NEW_PASSWORD);
  expect(page.url()).toBe(`${APP}/nouveau-mot-de-passe`);
  await page.getByRole("button", { name: "Enregistrer et entrer" }).click();
  await page.waitForURL(`${APP}/app`, { timeout: 30_000 });
  expect(errors).toEqual([]);
  await page.close();

  // Whoever was signed in elsewhere is not any more.
  expect((await pro.browser.get("/app")).status).toBe(307);

  // The same link again: over, with the way to another one.
  const late = await newDevice();
  await late.page.goto(link);
  await late.page
    .getByLabel("Nouveau mot de passe", { exact: true })
    .fill("yet-another-password");
  await late.page
    .getByRole("button", { name: "Enregistrer et entrer" })
    .click();
  await late.page
    .getByRole("link", { name: "Recevoir un nouveau lien" })
    .click();
  await late.page.getByRole("button", { name: "M’envoyer le lien" }).waitFor();
  expect(late.errors).toEqual([]);

  // The new password opens the door.
  await late.page
    .getByRole("button", { name: "Revenir à la connexion" })
    .click();
  await late.page.getByLabel("Email").fill(email);
  await late.page
    .getByLabel("Mot de passe", { exact: true })
    .fill(NEW_PASSWORD);
  await late.page.keyboard.press("Enter");
  await late.page.waitForURL(`${APP}/app`, { timeout: 30_000 });
  await late.page.close();
}, 120_000);

it("the page without a link offers one", async () => {
  const { page, errors } = await newDevice();
  await page.goto(`${APP}/nouveau-mot-de-passe`);
  await page.getByRole("link", { name: "Recevoir un nouveau lien" }).waitFor();
  expect(errors).toEqual([]);
  await page.close();
});
