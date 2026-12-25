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

// Questions before a visit, from one end to the other with the real
// PostgreSQL: she writes them, sends them from the visit, the client answers
// in their own space, she reads the answers back in the visit.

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

it("writes a questionnaire, sends it from the visit, and reads what the client answered", async () => {
  const { browser, businessId, appointmentId, clientEmail } =
    await professionalWithVisit("Noor", "Sacha");
  const { rows } = await db.query<{ id: string; day: string }>(
    `insert into public.appointments (
       business_id, client_id, service_id, starts_at, ends_at, status,
       service_name_snapshot, duration_minutes_snapshot, price_cents_snapshot,
       buffer_minutes_snapshot)
     select business_id, client_id, service_id, now() + interval '2 days',
       now() + interval '2 days 75 minutes', 'confirmed',
       service_name_snapshot, 75, 6000, 0
     from public.appointments where id = $1
     returning id, to_char(starts_at at time zone 'Europe/Paris', 'YYYY-MM-DD') as day`,
    [appointmentId],
  );
  const { id: visit, day } = rows[0]!;
  await db.query(
    "update public.clients set phone = '06 11 22 33 44' where business_id = $1",
    [businessId],
  );
  const { page, errors } = await signedInPage(browser, {
    phone: true,
    width: 390,
    height: 844,
  });

  // Written from a model, one question more, then put to use.
  await page.goto(`${APP}/app/forms`);
  await (
    await hydrated(page.getByRole("button", { name: /Avant l’intervention/ }))
  ).click();
  await page.getByRole("button", { name: "Ajouter une question" }).click();
  await page.getByLabel("Ta question").fill("Quel étage ?");
  expect(await noSideScroll(page)).toBe(true);
  await expectAccessible(page, "questionnaires, une question ouverte");
  await page.getByRole("button", { name: "Utiliser ce questionnaire" }).click();
  await page.getByText(/Il est prêt/).waitFor();
  await page.reload();
  await page.getByText("Prêt à envoyer").waitFor();
  await page.getByText("Quel étage").waitFor();

  // Sent from the visit: their space was closed, it opens for this address.
  await page.goto(`${APP}/app?date=${day}&rdv=${visit}`);
  await (
    await hydrated(
      page.getByRole("button", { name: /Envoyer.*Avant l’intervention/ }),
    )
  ).click();
  await page.getByText(clientEmail).waitFor();
  await page
    .getByRole("button", { name: "Ouvrir son espace et envoyer" })
    .click();
  await page.getByText("En attente de sa réponse").waitFor();
  const sent = await page
    .getByRole("link", { name: "WhatsApp" })
    .getAttribute("href");
  const path = `/espace/${businessId}/rendez-vous/${visit}`;
  expect(decodeURIComponent(sent!)).toContain(path);
  await capture(page, "questionnaire envoyé");

  // The client's own browser.
  const context = await newProfile(chrome);
  const tab = await context.newPage();
  await tab.setViewportSize({ width: 390, height: 844 });
  const tabErrors: string[] = [];
  tab.on("pageerror", (error) => tabErrors.push(error.message));
  await tab.goto("/espace/connexion");
  await signIn(tab, mailpitUrl, clientEmail);
  await tab.goto("/espace");
  await tab
    .getByText(/à remplir avant votre venue/i)
    .first()
    .waitFor();
  await tab.goto(path);
  await tab.getByRole("button", { name: "Répondre aux 5 questions" }).click();
  await tab.getByLabel(/Que se passe-t-il/).fill("Une fuite sous l’évier");
  await tab.getByText("Non", { exact: true }).click();
  await tab.getByRole("checkbox").check();
  await tab.getByLabel(/Quel étage/).fill("Troisième");
  await expectAccessible(tab, "questions côté client");
  await tab.getByRole("button", { name: "Envoyer mes réponses" }).click();
  await tab.getByText(/a vos réponses/).waitFor();
  await tab.reload();
  await tab.getByText(/a vos réponses/).waitFor();
  expect(tabErrors).toEqual([]);
  await context.close();

  // Read back in the visit, then marked read, for good.
  await page.reload();
  await (
    await hydrated(page.getByRole("button", { name: "Lire les réponses" }))
  ).click();
  await page.getByText("Une fuite sous l’évier").waitFor();
  await page.getByText("Troisième").waitFor();
  await page.getByText(/Coché le/).waitFor();
  await expectAccessible(page, "réponses dans le rendez-vous");
  await capture(page, "questionnaire lu");
  await page.getByRole("button", { name: "C’est lu" }).click();
  await page.getByText("Réponse lue").waitFor();
  await page.reload();
  await page.getByText("Réponse lue").waitFor();
  expect(errors).toEqual([]);
  await page.context().close();
});
