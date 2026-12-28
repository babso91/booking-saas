import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { expect, it } from "vitest";

import { signedInPage } from "./support/ecrin";
import { behindIngress } from "./support/ingress";
import { APP, Browser, db, professionalWithVisit } from "./support/studio";

// The pause after wrong passwords, on the sign-in page itself
// (docs/AUTH_ONBOARDING_CONTRACT.md).

/** The one support/studio.ts gives its accounts. */
const PASSWORD = "correct-horse-battery";

async function loginPage(address: string) {
  const { page, errors } = await signedInPage(new Browser(), {
    appearance: null,
  });
  await behindIngress(page.context(), address);
  await page.goto(`${APP}/login`);
  return { page, errors };
}

const send = async (page: Page, email: string, password: string) => {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mot de passe", { exact: true }).fill(password);
  await page.keyboard.press("Enter");
};
const pause = (page: Page) => page.getByRole("dialog");

/** Five wrong passwords: each one is answered before the next. */
async function failFive(page: Page, email: string) {
  for (let tries = 1; tries <= 5; tries += 1) {
    const answered = page.waitForResponse(
      (response) => response.request().method() === "POST",
    );
    await send(page, email, `wrong-password-${tries}`);
    await answered;
    if (tries < 5) await page.getByText("Identifiants incorrects").waitFor();
  }
  await pause(page).waitFor();
}

const secondsLeft = async (page: Page) => {
  const text = await pause(page).getByRole("timer").innerText();
  const [, minutes, seconds] = /(?:(\d+) min )?(\d+)/.exec(text)!;
  return Number(minutes ?? 0) * 60 + Number(seconds);
};

it("holds after five wrong passwords, through a reload, then lets the right one in", async () => {
  const pro = await professionalWithVisit("Nour", "Lou");
  const { rows } = await db.query<{ email: string }>(
    "select email from auth.users where id = $1",
    [pro.browser.member!.userId],
  );
  const email = rows[0]!.email;
  const { page, errors } = await loginPage("203.0.113.90");
  await failFive(page, email);

  // A reload forgets nothing: even the right password waits.
  await page.reload();
  await send(page, email, PASSWORD);
  await pause(page).waitFor();
  const left = await secondsLeft(page);
  expect(left).toBeGreaterThan(5);
  expect(left).toBeLessThanOrEqual(30);

  // The page opens again by itself, and she is in.
  await pause(page).waitFor({ state: "detached", timeout: 35_000 });
  await send(page, email, PASSWORD);
  await page.waitForURL(`${APP}/app`, { timeout: 30_000 });
  expect(errors).toEqual([]);
  await page.close();
}, 120_000);

it("answers the same for an unknown account; a long wait leaves the way to a forgotten password", async () => {
  const email = `nobody-${randomUUID().slice(0, 8)}@pro.test`;
  const { page, errors } = await loginPage("203.0.113.91");
  await failFive(page, email);

  await page.reload();
  await send(page, email, PASSWORD);
  await pause(page).waitFor();
  const left = await secondsLeft(page);
  expect(left).toBeGreaterThan(5);
  expect(left).toBeLessThanOrEqual(30);
  // One more wrong password once it is over: a minute, that can be left.
  await pause(page).waitFor({ state: "detached", timeout: 35_000 });
  await send(page, email, "wrong-password-6");
  await page.getByText("Identifiants incorrects").waitFor();
  await send(page, email, "wrong-password-7");
  await pause(page).waitFor();
  expect(await secondsLeft(page)).toBeGreaterThan(30);
  await page.getByRole("button", { name: "Revenir au formulaire" }).click();
  await page.getByRole("button", { name: "Mot de passe oublié ?" }).click();
  await page.getByRole("button", { name: "M’envoyer le lien" }).waitFor();
  expect(errors).toEqual([]);
  await page.close();
}, 120_000);
