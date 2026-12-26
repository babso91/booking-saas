import type { Browser as Chromium } from "playwright";
import { afterAll, beforeAll, expect, inject, it } from "vitest";

import {
  addDays,
  businessToday,
  dayLabel,
} from "@/features/public-booking/client/business-time";

import { launchBrowser, newProfile, signIn } from "./support/browser";
import { capture } from "./support/capture";
import {
  expectAccessible,
  hydrated,
  noSideScroll,
  signedInPage,
} from "./support/ecrin";
import { startIngress } from "./support/hub-ingress";
import { behindIngress } from "./support/ingress";
import { APP, Browser, db, professionalWithVisit } from "./support/studio";

// Levels and referral, from one end to the other with the real PostgreSQL:
// she sets them, the client sees their level and makes a link, someone books
// with it, and the points arrive once that first visit is done.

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

it("sets levels and a referral, and pays whoever sent someone", async () => {
  const { browser, businessId, appointmentId, clientEmail } =
    await professionalWithVisit("Noor", "Sacha");
  await db.query("delete from public.business_hours where business_id = $1", [
    businessId,
  ]);
  await db.query(
    `insert into public.business_hours (business_id, weekday, starts_at, ends_at)
     select $1, day, '09:00', '19:00' from generate_series(0, 6) day`,
    [businessId],
  );
  // Two visits never share an hour, even past ones.
  const done = (id: string, hoursAgo: number) =>
    db.query(
      `update public.appointments set status = 'completed',
         starts_at = now() - make_interval(hours => $2),
         ends_at = now() - make_interval(hours => $2 - 1)
       where id = $1`,
      [id, hoursAgo],
    );
  const { rows } = await db.query<{ client: string; slug: string }>(
    `select a.client_id as client, b.slug from public.appointments a
     join public.businesses b on b.id = a.business_id where a.id = $1`,
    [appointmentId],
  );
  const { client, slug } = rows[0]!;
  const opened = await browser.supabase().rpc("client_hub_set_access", {
    p_business_id: businessId,
    p_client_id: client,
    p_granted: true,
  });
  expect(opened.error).toBeNull();

  // The programme, then three levels ready to use: the first visit counts.
  const { page, errors } = await signedInPage(browser, PHONE);
  await page.goto(`${APP}/app/loyalty`);
  await (
    await hydrated(page.getByRole("button", { name: "Activer le programme" }))
  ).click();
  await page.getByRole("button", { name: "Activer", exact: true }).click();
  await page.getByText("Programme activé.").waitFor();
  await page
    .getByRole("button", { name: "Commencer avec trois niveaux" })
    .click();
  await page.getByLabel("Dès").first().fill("1");
  await page
    .getByLabel(/^Avantage/)
    .first()
    .fill("Une boisson offerte");
  await page.getByRole("switch", { name: /Proposer le parrainage/ }).click();
  await page.getByLabel(/^Points offerts/).fill("75");
  expect(await noSideScroll(page)).toBe(true);
  await expectAccessible(page, "niveaux et parrainage");
  await page.getByRole("button", { name: "Enregistrer" }).last().click();
  await page.getByText("Niveaux et parrainage enregistrés.").waitFor();
  await capture(page, "niveaux enregistrés");
  await done(appointmentId, 5);

  // The client's own space: the level, then a link of their own.
  const context = await newProfile(chrome);
  const tab = await context.newPage();
  await tab.setViewportSize(PHONE);
  const tabErrors: string[] = [];
  tab.on("pageerror", (error) => tabErrors.push(error.message));
  await tab.goto("/espace/connexion");
  await signIn(tab, mailpitUrl, clientEmail);
  await tab.goto(`/espace/${businessId}/fidelite`);
  const level = tab.getByRole("region", { name: "Votre niveau" });
  await level.getByText(/^1\s+visite sur les 12 derniers mois/).waitFor();
  await level.getByText("Une boisson offerte").waitFor();
  await expectAccessible(tab, "fidélité côté client");
  await capture(tab, "niveau côté client");
  await tab.getByRole("button", { name: "Créer mon lien" }).click();
  const shared = await tab.getByText(/parrainage=/).textContent();
  await expectAccessible(tab, "lien de parrainage");
  await capture(tab, "lien de parrainage");

  // Someone who received it books, and is told nothing about who sent them.
  const visitor = await signedInPage(new Browser(), {
    ...PHONE,
    appearance: null,
  });
  await behindIngress(visitor.page.context(), "203.0.113.92");
  const other = visitor.page;
  const link = new URL(shared!);
  expect(link.pathname).toBe(`/b/${slug}`);
  await other.goto(APP + link.pathname + link.search);
  await other.getByRole("button", { name: /Rehaussement de cils/ }).click();
  // Tomorrow: late in the day, today has no slot left.
  const tomorrow = dayLabel(addDays(businessToday("Europe/Paris"), 1));
  await other
    .getByRole("button", { name: new RegExp(`, ${tomorrow}$`) })
    .click();
  const slots = other.getByRole("list", { name: `Créneaux du ${tomorrow}` });
  await slots.waitFor();
  await slots.getByRole("button").first().click();
  await other.getByLabel(/^Prénom/).fill("Inès");
  await other.getByLabel(/^Email/).fill(`ines-${slug}@client.test.local`);
  await other.getByRole("button", { name: "Continuer" }).click();
  await other.getByRole("button", { name: /Confirmer la réservation/ }).click();
  await other.getByRole("heading", { name: "Rendez-vous confirmé" }).waitFor();
  const booked = await db.query<{ id: string; state: string }>(
    `select r.source_appointment_id as id, r.state from private.referrals r
     where r.business_id = $1 and r.referrer_client_id = $2`,
    [businessId, client],
  );
  expect(booked.rows).toMatchObject([{ state: "claimed" }]);

  // Nothing before the visit is done; then the points, once.
  await tab.reload();
  await level.waitFor();
  expect(await tab.getByText(/Parrainage/).count()).toBe(0);
  await done(booked.rows[0]!.id, 2);
  await tab.reload();
  await tab
    .getByText(/Parrainage/)
    .first()
    .waitFor();
  const paid = await db.query<{ points: number }>(
    `select points_delta as points from public.loyalty_events
     where client_id = $1 and type = 'referral_reward'`,
    [client],
  );
  expect(paid.rows).toEqual([{ points: 75 }]);

  // And the pro reads what to offer in the client's file.
  await page.goto(`${APP}/app/clients/${client}`);
  await (await hydrated(page.getByRole("tab", { name: "Dossier" }))).click();
  await page.getByText("Niveau Fidèle").waitFor();
  await page.getByText("À lui offrir : Une boisson offerte").waitFor();
  await page.getByText("Niveau Fidèle").scrollIntoViewIfNeeded();
  await expectAccessible(page, "niveau dans la fiche");
  await capture(page, "niveau dans la fiche");

  expect(errors).toEqual([]);
  expect(tabErrors).toEqual([]);
  expect(visitor.errors).toEqual([]);
  await context.close();
  await other.context().close();
  await page.context().close();
});
