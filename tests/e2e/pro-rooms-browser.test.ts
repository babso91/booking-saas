import { describe, expect, it } from "vitest";

import { capture } from "./support/capture";
import { look, noSideScroll, signedInPage } from "./support/ecrin";
import { APP, db, professionalWithVisit } from "./support/studio";

// Her space, signed in for real: her site, her Studio and back, then each room.
describe.each([
  { name: "phone", width: 390, phone: true, style: "studio" },
  { name: "computer", width: 1280, phone: false, style: "classique" },
])("signed in, $name", ({ name, width, phone, style }) => {
  it("space, site, Studio and back; client file; payments to turn on", async () => {
    const pro = await professionalWithVisit("Nour", "Lou");
    const { page, errors } = await signedInPage(pro.browser, {
      appearance: look(style),
      width,
      height: 860,
      phone,
    });
    const { rows } = await db.query<{ slug: string; client: string }>(
      `select b.slug, c.id as client from public.businesses b
         join public.clients c on c.business_id = b.id where b.id = $1`,
      [pro.businessId],
    );
    const { slug, client } = rows[0]!;
    const menu = async () => {
      await page.goto(`${APP}/app`);
      // Classique on a computer lists every room in its side bar.
      if (!phone) return page.locator("aside").first();
      await page
        .getByRole("button", { name: /^(Plus|Compte|Menu)/ })
        .last()
        .click();
      return page.getByRole("dialog").last();
    };
    // Space → her public page (new tab).
    const link = (await menu()).locator(`a[href$="/b/${slug}"]`).first();
    const [site] = await Promise.all([
      page.context().waitForEvent("page"),
      link.click(),
    ]);
    await site.getByText("Rehaussement de cils").first().waitFor();
    await site.close();
    // Space → Studio → space.
    await (await menu()).locator('a[href="/app/site"]').first().click();
    await page.waitForURL(`${APP}/app/site`);
    await page.getByRole("button", { name: "Univers", exact: true }).waitFor();
    await capture(page, `rooms ${name} studio`);
    await page.getByText("Tableau de bord").first().click();
    await page.waitForURL(`${APP}/app`);
    // Every room answers, without side scroll.
    for (const room of [
      "/app",
      "/app/clients",
      "/app/clients/import",
      `/app/clients/${client}`,
      "/app/services",
      "/app/money",
      "/app/offers",
      "/app/growth",
      "/app/requests",
      "/app/settings/travel",
      "/app/settings/emails",
      "/app/settings/appearance",
      "/app/settings/payments",
      "/app/abonnement",
    ]) {
      const answer = await page.goto(`${APP}${room}`);
      await page.waitForTimeout(700);
      expect.soft(answer!.status(), room).toBe(200);
      expect.soft(await noSideScroll(page), room).toBe(true);
      await capture(page, `rooms ${name} ${room.replace(client, "fiche")}`);
    }
    // These servers hold test keys (support/stripe.ts); without any, the room
    // says « bientôt » (payments-room.test.tsx).
    const payments = page.getByRole("region", { name: "Paiement en ligne" });
    await page.goto(`${APP}/app/settings/payments`);
    await payments
      .getByRole("button", { name: "Activer avec Stripe" })
      .waitFor();
    expect(errors).toEqual([]);
  });
});
