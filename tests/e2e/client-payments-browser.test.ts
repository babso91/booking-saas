import { randomUUID } from "node:crypto";

import type { Browser as Chromium, BrowserContext, Page } from "playwright";
import { afterAll, beforeAll, expect, it } from "vitest";

import {
  addDays,
  businessToday,
  dayLabel,
} from "@/features/public-booking/client/business-time";

import { launchBrowser, signIn, subjectTo } from "./support/browser";
import { capture } from "./support/capture";
import { expectAccessible } from "./support/ecrin";
import { HUB_URL, startIngress } from "./support/hub-ingress";
import { playCardForm, runPayments, sentToStripe } from "./support/stripe";
import { APP, db, env, professionalWithVisit } from "./support/studio";

// Money end to end, on a phone, against the production build and PostgreSQL:
// the booking page takes the deposit, the customer's space takes the rest,
// a cancellation on either side says what comes back, and that is what is
// sent. Only Stripe is played (support/stripe.ts).

const TZ = "Europe/Paris";
const origin = env.hubOriginUrl;
let chromium: Chromium;
let ingress: Awaited<ReturnType<typeof startIngress>>;
const opened: BrowserContext[] = [];

beforeAll(async () => {
  ingress = await startIngress(env.hubProxySecret);
  chromium = await launchBrowser();
});
afterAll(async () => {
  for (const context of opened) await context.close().catch(() => undefined);
  await chromium?.close();
  await ingress?.stop();
});

async function phone(baseURL: string) {
  const context = await chromium.newContext({
    baseURL,
    ignoreHTTPSErrors: true,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: "fr-FR",
    timezoneId: TZ,
    reducedMotion: "reduce",
  });
  opened.push(context);
  return context;
}

/** Open every day, 60 € a visit, a quarter of it asked to book. */
async function salon(keepOnTime: number) {
  const pro = await professionalWithVisit("Lina", "Lou");
  const { businessId } = pro;
  const { rows } = await db.query<{ slug: string; service: string }>(
    `select b.slug, s.id as service from public.businesses b
       join public.services s on s.business_id = b.id where b.id = $1`,
    [businessId],
  );
  await db.query("delete from public.business_hours where business_id = $1", [
    businessId,
  ]);
  await db.query(
    `insert into public.business_hours (business_id, weekday, starts_at, ends_at)
     select $1, day, '08:00', '20:00' from generate_series(0, 6) day`,
    [businessId],
  );
  await db.query(
    "update public.business_settings set cancellation_lead_minutes = 1440 where business_id = $1",
    [businessId],
  );
  const account = "acct_" + randomUUID().replaceAll("-", "");
  await db.query("insert into private.connect_accounts values ($1, $2, true)", [
    businessId,
    account,
  ]);
  const { error } = await pro.browser.supabase().rpc("client_payment_rule", {
    p_business_id: businessId,
    p_service_id: rows[0]!.service,
    p_rule: {
      mode: "deposit",
      label: "acompte",
      unit: "percent",
      value: 25,
      keepOnTime,
      balanceOnline: true,
    },
  });
  expect(error).toBeNull();
  return { pro, businessId, account, slug: rows[0]!.slug };
}

/** Books three days ahead: her first card is refused, the second accepted. */
async function book(page: Page, slug: string) {
  const email = `ines-${randomUUID().slice(0, 8)}@client.test`;
  const day = dayLabel(addDays(businessToday(TZ), 3));
  await page.goto(`/b/${slug}`);
  await page.getByRole("button", { name: /Rehaussement de cils/ }).click();
  await page.getByText(/Un acompte de 15,00.* vous sera demandé/).waitFor();
  await page.getByRole("button", { name: new RegExp(`, ${day}$`) }).click();
  await page
    .getByRole("list", { name: `Créneaux du ${day}` })
    .getByRole("button")
    .first()
    .click();
  await page.getByLabel(/^Prénom/).fill("Inès");
  await page.getByLabel(/^Email/).fill(email);
  await page.getByRole("button", { name: "Continuer" }).click();
  await page.getByText("Acompte à régler").waitFor();
  await page.getByRole("checkbox").check();
  await expectAccessible(page, "the terms of the deposit");
  await capture(page, "payment-01-terms");
  await page
    .getByRole("button", { name: "Continuer vers le paiement" })
    .click();
  await page.getByText("Carte de test").waitFor();
  await capture(page, "payment-02-card");
  const pay = page.getByRole("button", { name: /^Payer 15,00/ });
  await pay.click();
  await page.getByText("Carte refusée : rien n’a été débité").waitFor();
  await pay.click();
  await page.getByRole("heading", { name: "Rendez-vous confirmé" }).waitFor();
  await page.getByText("Acompte payé").waitFor();
  await capture(page, "payment-03-booked");
  return email;
}

/** That visit, as its customer opens it in her own space. */
async function herVisit(page: Page, email: string, businessId: string) {
  const { rows } = await db.query<{ id: string }>(
    `select a.id from public.appointments a join public.clients c on c.id = a.client_id
     where a.business_id = $1 and c.email = $2`,
    [businessId, email],
  );
  expect(rows).toHaveLength(1);
  // Sent at once, as for an unpaid booking: it opens her visit to her.
  await subjectTo(env.mailpitUrl, email, /confirm/i);
  await page.goto("/espace/connexion");
  await signIn(page, env.mailpitUrl, email);
  const path = `/espace/${businessId}/rendez-vous/${rows[0]!.id}`;
  return { id: rows[0]!.id, open: () => page.goto(path) };
}

const refunds = (account: string) =>
  sentToStripe(account)
    .filter((sent) => sent.kind === "refunds")
    .map((sent) => Number(sent.fields.amount))
    .sort((a, b) => a - b);

it("a deposit, then the rest once there; the professional cancels: all of it comes back", async () => {
  const { pro, businessId, account, slug } = await salon(100);
  const context = await phone(HUB_URL);
  await playCardForm(context, origin, account);
  const page = await context.newPage();
  const visit = await herVisit(page, await book(page, slug), businessId);

  // Nothing more is asked before she is there.
  await visit.open();
  await page.getByRole("button", { name: "Annuler ce rendez-vous" }).waitFor();
  expect(await page.getByText("Reste à régler").count()).toBe(0);
  const {
    rows: [begun],
  } = await db.query<{ day: string }>(
    `update public.appointments set starts_at = now() - interval '3 hours',
       ends_at = now() - interval '105 minutes' where id = $1
     returning (starts_at at time zone $2)::date::text as day`,
    [visit.id, TZ],
  );
  await visit.open();
  await page.getByRole("heading", { name: /Reste à régler 45,00/ }).waitFor();
  await page.getByRole("button", { name: /^Payer 45,00/ }).click();
  await page.getByText("Carte de test").waitFor();
  await capture(page, "payment-04-rest");
  await page.getByRole("button", { name: /^Payer 45,00/ }).click();
  await page.getByRole("heading", { name: /Réglé en ligne/ }).waitFor();
  await expectAccessible(page, "the visit, all paid");
  await capture(page, "payment-05-all-paid");
  expect(refunds(account)).toEqual([]);

  // From her agenda, the professional reads what it does, then cancels.
  const desk = await phone(APP);
  await desk.addCookies(
    [...pro.browser.cookies].map(([name, value]) => ({
      name,
      value,
      url: APP,
    })),
  );
  const agenda = await desk.newPage();
  await agenda.goto(`/app?date=${begun!.day}&rdv=${visit.id}`);
  await agenda.getByRole("button", { name: "Annuler le rendez-vous" }).click();
  const dialog = agenda.getByRole("dialog", {
    name: "Annuler ce rendez-vous ?",
  });
  await dialog
    .getByText(/^60,00.* sont rendus\.$/)
    .first()
    .waitFor();
  await dialog.getByRole("radio", { name: /C’est moi/ }).check();
  await capture(agenda, "payment-06-professional-cancels");
  await dialog.getByRole("button", { name: "Annuler le rendez-vous" }).click();
  await dialog.waitFor({ state: "hidden" });

  await visit.open();
  await page.getByText("Un remboursement est en route").waitFor();
  expect(refunds(account)).toEqual([]);
  await runPayments(origin);
  // Asked again, nothing leaves twice.
  await runPayments(origin);
  expect(refunds(account)).toEqual([1500, 4500]);
  await visit.open();
  await page
    .getByRole("heading", { name: /Rendu sur votre carte 60,00/ })
    .waitFor();
  await capture(page, "payment-07-all-returned");
});

it("the customer cancels in time: she reads what is kept, and gets the rest back", async () => {
  const { businessId, account, slug } = await salon(40);
  const context = await phone(HUB_URL);
  await playCardForm(context, origin, account);
  const page = await context.newPage();
  const visit = await herVisit(page, await book(page, slug), businessId);
  await visit.open();
  await page.getByRole("button", { name: "Annuler ce rendez-vous" }).click();
  const dialog = page.getByRole("dialog", { name: "Annuler ce rendez-vous ?" });
  await dialog.getByText(/^9,00/).waitFor();
  await dialog.getByText(/^6,00/).waitFor();
  await expectAccessible(page, "what comes back when she cancels");
  await capture(page, "payment-08-customer-cancels");
  await dialog.getByRole("button", { name: "Confirmer l’annulation" }).click();
  await page.getByText("Un remboursement est en route").waitFor();
  await runPayments(origin);
  expect(refunds(account)).toEqual([900]);
  await visit.open();
  await page
    .getByRole("heading", { name: /Rendu sur votre carte 9,00/ })
    .waitFor();
});
