import { expect, it } from "vitest";
import { businessToday } from "@/features/public-booking/client/business-time";
import { sampleSite } from "@/features/experience/fixtures/sample-sites";
import {
  bookingFormats,
  type BookingFormat,
} from "@/features/public-booking/formats";
import {
  expectAccessible,
  hydrated,
  look,
  noSideScroll,
  signedInPage,
} from "./support/ecrin";
import { APP, db, professionalWithVisit, wear } from "./support/studio";

async function provider() {
  const pro = await professionalWithVisit("Nina", "Lou");
  const {
    rows: [business],
  } = await db.query<{ slug: string }>(
    "select slug from public.businesses where id = $1",
    [pro.businessId],
  );
  await db.query(
    `insert into public.business_hours (business_id, weekday, starts_at, ends_at)
      select $1, day, '09:00', '18:00' from generate_series(0,6) day`,
    [pro.businessId],
  );
  return { ...pro, slug: business!.slug };
}

it("publishes the chosen Core booking format, preserves it across universes and takes a visitor to a real slot", async () => {
  const pro = await provider();
  const { page, errors } = await signedInPage(pro.browser, {
    width: 390,
    phone: true,
    appearance: null,
  });
  try {
    await page.route("https://images.unsplash.com/**", (route) =>
      route.abort(),
    );
    await page.goto(APP + "/app/site");
    const saved = page
      .getByRole("status")
      .filter({ hasText: "Brouillon enregistré" });
    await saved.waitFor();
    const settings = page.getByRole("button", {
      name: "Réservation",
      exact: true,
    });
    await settings.click();
    const formats = page.getByRole("group", {
      name: "Parcours de réservation",
    });
    expect(await formats.getByRole("radio").count()).toBe(5);
    expect(
      await formats.getByRole("radio", { name: /^Classique/ }).isChecked(),
    ).toBe(true);
    await formats.getByRole("radio", { name: /^Chronologique/ }).check();
    await formats.getByRole("button", { name: "Simuler ce parcours" }).click();
    // In its own document, which cannot book (point 43).
    const preview = page
      .frameLocator('iframe[title^="Ta page"]')
      .getByRole("dialog", { name: /Réserver chez/ });
    await preview.getByText("Simulation · Rien n’est réservé").waitFor();
    // Chronologique: the next seven bookable days, then the seven after.
    await preview.getByRole("button", { name: "Sept jours suivants" }).click();
    await preview
      .getByRole("button", { name: / à \d{2}:\d{2}$/ })
      .first()
      .waitFor();
    const simulation = page.getByRole("dialog", {
      name: "Simulation du parcours client",
    });
    await simulation
      .getByRole("button", { name: "Fermer", exact: true })
      .click();
    await simulation.waitFor({ state: "detached" });
    await saved.waitFor();
    await page.getByRole("button", { name: "Univers", exact: true }).click();
    await page.getByRole("button", { name: /^Sensoriel Lent/ }).click();
    await settings.click();
    expect(
      await formats.getByRole("radio", { name: /^Chronologique/ }).isChecked(),
    ).toBe(true);
    await saved.waitFor();
    await page.getByRole("button", { name: "Publier", exact: true }).click();
    await page.getByRole("button", { name: "Publié ✓" }).waitFor();
    await page.context().clearCookies();
    await page.goto(APP + "/b/" + pro.slug);
    await (
      await hydrated(
        page
          .locator("[data-header-action]")
          .getByRole("button", { name: "Réserver" }),
      )
    ).click();
    const dialog = page.getByRole("dialog");
    expect(
      await dialog
        .getByRole("button", { name: "Semaine", exact: true })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    const slots = dialog.getByRole("button", { name: / à \d{2}:\d{2}$/ });
    // Late in the day all of today's openings can be in the past: the next
    // seven days (Chronologique) are read instead.
    const today = businessToday("Europe/Paris");
    const [response] = await Promise.all([
      page.waitForResponse((res) => {
        const url = new URL(res.url());
        return (
          url.pathname.endsWith("/availability") &&
          url.searchParams.has("through") &&
          (url.searchParams.get("date") ?? "") > today
        );
      }),
      dialog.getByRole("button", { name: "Sept jours suivants" }).click(),
    ]);
    const { data } = (await response.json()) as {
      data: { days: { date: string; slots: Record<string, string>[] }[] };
    };
    expect(data.days).toHaveLength(7);
    for (const day of data.days) {
      expect(Object.keys(day).sort()).toEqual(["date", "slots"]);
      for (const slot of day.slots)
        expect(Object.keys(slot).sort()).toEqual(["localStartsAt", "startsAt"]);
    }
    const chosenTime = (await slots.first().getAttribute("aria-label"))!;
    await slots.first().click();
    await dialog.getByRole("heading", { name: "Vos coordonnées" }).waitFor();
    await dialog.getByRole("button", { name: "Changer de créneau" }).click();
    expect(
      await dialog
        .getByRole("button", { name: chosenTime, exact: true })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(await noSideScroll(page)).toBe(true);
    expect(errors).toEqual([]);
  } finally {
    await page.context().close();
  }
});

// Higani point 234: her fine booking settings wait folded under the
// essential choice; open to Core; what she changed is counted on them.
it("keeps advanced booking settings folded, open to Core, and publishes a sheet she chose", async () => {
  const pro = await provider();
  const { page, errors } = await signedInPage(pro.browser, {
    width: 390,
    phone: true,
    appearance: null,
  });
  try {
    await page.route("https://images.unsplash.com/**", (r) => r.abort());
    await page.goto(APP + "/app/site");
    const saved = page
      .getByRole("status")
      .filter({ hasText: "Brouillon enregistré" });
    await saved.waitFor();
    const studio = page.getByRole("dialog", { name: "Studio de création" });
    await studio
      .getByRole("button", { name: "Réservation", exact: true })
      .click();
    const fold = studio
      .locator("details")
      .filter({ hasText: "Réglages avancés" });
    expect(await fold.evaluate((el) => (el as HTMLDetailsElement).open)).toBe(
      false,
    );
    const entry = studio.getByRole("group", {
      name: "Entrée de la réservation",
    });
    expect(await entry.isVisible()).toBe(false);
    await fold.getByText("Réglages avancés").click();
    await entry.getByRole("button", { name: "Feuille" }).click();
    await fold.getByText("1 modifié", { exact: true }).waitFor();
    expect(
      await fold.getByText(/Jusqu’à \d+ jours à l’avance/).isVisible(),
    ).toBe(true);
    await expectAccessible(page, "studio advanced booking");
    await saved.waitFor();
    await page.getByRole("button", { name: "Publier", exact: true }).click();
    await page.getByRole("button", { name: "Publié ✓" }).waitFor();
    // Open once, it stays open for her.
    await page.reload();
    await studio
      .getByRole("button", { name: "Réservation", exact: true })
      .click();
    await entry.waitFor();
    await page.context().clearCookies();
    await page.goto(APP + "/b/" + pro.slug);
    await (
      await hydrated(
        page
          .locator("[data-header-action]")
          .getByRole("button", { name: "Réserver" }),
      )
    ).click();
    expect(
      await page.getByRole("dialog").getAttribute("data-booking-entry"),
    ).toBe("sheet");
    expect(errors).toEqual([]);
  } finally {
    await page.context().close();
  }
});

it("returns from contact to the same week or day and closes a Calendar preview back to the Studio", async () => {
  const pro = await provider();
  const { page, errors } = await signedInPage(pro.browser, {
    width: 390,
    phone: true,
    appearance: null,
  });
  try {
    await page.route("https://images.unsplash.com/**", (r) => r.abort());
    await page.goto(APP + "/app/site");
    await page
      .getByRole("status")
      .filter({ hasText: "Brouillon enregistré" })
      .waitFor();
    const studio = page.getByRole("dialog", { name: "Studio de création" });
    await studio
      .getByRole("button", { name: "Réservation", exact: true })
      .click();
    await studio.getByRole("radio", { name: /^Calendrier/ }).check();
    const opener = studio.getByRole("button", { name: "Simuler ce parcours" });
    await opener.click();
    // In its own document, which cannot book (point 43).
    const dialog = page
      .frameLocator('iframe[title^="Ta page"]')
      .getByRole("dialog", { name: /Réserver chez/ });
    const button = (name: string) =>
      dialog.getByRole("button", { name, exact: true });
    const back = dialog.getByRole("button", { name: /Retour$/ });
    await button("Semaine").click();
    await button("Semaine suivante").click();
    const slot = dialog
      .getByRole("button", { name: / à \d{2}:\d{2}$/ })
      .first();
    await slot.waitFor();
    const name = (await slot.getAttribute("aria-label"))!;
    await slot.click();
    await dialog.getByRole("heading", { name: "Vos coordonnées" }).waitFor();
    // The simulation's own step: the studio's page does not move.
    await page.evaluate(() => window.history.back());
    await dialog
      .getByRole("heading", { name: "Choisissez un créneau" })
      .waitFor();
    expect(await button("Semaine").getAttribute("aria-pressed")).toBe("true");
    expect(await button(name).getAttribute("aria-pressed")).toBe("true");
    await button("Mois").click();
    const day = dialog
      .getByRole("button", { name: /, [1-9]\d* créneaux$/ })
      .first();
    await day.waitFor();
    const period = await dialog.locator("header [aria-live]").innerText();
    await day.click();
    expect(await button("Jour").getAttribute("aria-pressed")).toBe("true");
    const daySlot = dialog
      .getByRole("button", { name: / à \d{2}:\d{2}$/ })
      .first();
    await daySlot.waitFor();
    const chosenDay = (await daySlot.getAttribute("aria-label"))!;
    await daySlot.click();
    await dialog.getByRole("heading", { name: "Vos coordonnées" }).waitFor();
    await dialog
      .locator("[data-booking-scroll]")
      .evaluate((el) => el.scrollTo(0, el.scrollHeight));
    const bounds = await back.boundingBox();
    expect(bounds!.y).toBeGreaterThanOrEqual(0);
    expect(bounds!.y).toBeLessThan(190);
    await back.click();
    expect(await button("Jour").getAttribute("aria-pressed")).toBe("true");
    await button(chosenDay).waitFor();
    await back.click();
    expect(await button("Mois").getAttribute("aria-pressed")).toBe("true");
    expect(await dialog.locator("header [aria-live]").innerText()).toBe(period);
    await back.click();
    await dialog.waitFor({ state: "detached" });
    expect(await page.url()).toBe(APP + "/app/site");
    expect(
      await studio
        .getByRole("button", { name: "Réservation", exact: true })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    await opener.click();
    await dialog.getByRole("button", { name: /Fermer la simulation/ }).click();
    await dialog.waitFor({ state: "detached" });
    expect(await noSideScroll(page)).toBe(true);
    expect(errors).toEqual([]);
  } finally {
    await page.context().close();
  }
});

it.each([
  { universe: "mila", width: 390, plan: "core" },
  { universe: "alma", width: 320, plan: "signature" },
  { universe: "nail-lab", width: 1280, plan: "signature" },
] as const)(
  "renders every public format in $universe at $width px",
  async ({ universe, width, plan }) => {
    const pro = await provider();
    const base = sampleSite(universe);
    const actor = pro.browser.member!.userId;
    await db.query("select public.set_site_plan($1, $2)", [
      pro.businessId,
      plan,
    ]);
    const { page, errors } = await signedInPage(pro.browser, {
      width,
      phone: width < 600,
      appearance: null,
    });
    try {
      await page.context().clearCookies();
      // Each format is a fresh visit: a booking in progress is kept in
      // sessionStorage (point 67) and would resume the previous format's step.
      await page.addInitScript(() => window.sessionStorage.clear());
      if (width === 320) await page.emulateMedia({ reducedMotion: "reduce" });
      let revision = 0;
      for (const format of bookingFormats) {
        const { rows } = await db.query<{ revision: number }>(
          "select public.save_site_draft($1, $2, $3, 1, $4::jsonb) as revision",
          [
            pro.businessId,
            actor,
            revision,
            JSON.stringify({ ...base, bookingFormat: format }),
          ],
        );
        revision = rows[0]!.revision;
        await db.query("select * from public.publish_site($1, $2, $3)", [
          pro.businessId,
          actor,
          revision,
        ]);
        await page.goto(APP + "/b/" + pro.slug);
        await (
          await hydrated(
            page
              .locator("[data-header-action]")
              .getByRole("button", { name: "Réserver" }),
          )
        ).click();
        const dialog = page.getByRole("dialog", {
          name: "Réserver chez " + base.brand.name,
        });
        await dialog.locator(`[data-booking-format="${format}"]`).waitFor();
        if (format === "showcase")
          await dialog.getByText(base.brand.intro, { exact: true }).waitFor();
        if (format === "guided")
          await dialog
            .getByRole("navigation", { name: "Étapes de la réservation" })
            .waitFor();
        if (
          format === "classic" ||
          format === "guided" ||
          format === "showcase"
        ) {
          await dialog
            .getByRole("button", { name: /Rehaussement de cils/ })
            .click();
        }
        const initialView: Record<BookingFormat, string> = {
          classic: "Jour",
          guided: "Jour",
          showcase: "Jour",
          calendar: "Mois",
          chronological: "Semaine",
        };
        const active = dialog.getByRole("button", {
          name: initialView[format],
          exact: true,
        });
        await active.waitFor();
        expect(await active.getAttribute("aria-pressed")).toBe("true");
        expect(await noSideScroll(page)).toBe(true);
        if (format === "calendar")
          await expectAccessible(page, universe + " booking calendar");
      }
      expect(errors).toEqual([]);
    } finally {
      await page.context().close();
    }
  },
  90_000,
);

it("remembers each Signature agenda across devices and universes and enforces the plan on a stale open page", async () => {
  const pro = await provider();
  const { page, errors } = await signedInPage(pro.browser, {
    width: 390,
    phone: true,
    appearance: look("ecrin", "glass"),
  });
  try {
    await page.goto(APP + "/app");
    const selector = page.getByRole("combobox", { name: "Format d’agenda" });
    expect(await selector.count()).toBe(0);
    await db.query("select public.set_site_plan($1, 'signature')", [
      pro.businessId,
    ]);
    await page.reload();
    await (await hydrated(selector)).selectOption("visual");
    await page.locator('[data-agenda-format="visual"]').waitFor();
    expect(
      await page
        .getByRole("button", { name: "Mois", exact: true })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    await page
      .getByRole("button", { name: /1 rendez-vous,/ })
      .first()
      .waitFor();
    expect(await noSideScroll(page)).toBe(true);
    await selector.selectOption("availability");
    const available = page.getByLabel("Afficher les disponibilités");
    await available.selectOption({ label: "Rehaussement de cils" });
    await page.getByRole("button", { name: "Semaine suivante" }).click();
    await page
      .locator('[data-agenda-format="availability"]')
      .getByText("09:00", { exact: true })
      .first()
      .waitFor();
    expect(await available.locator("option:checked").textContent()).toBe(
      "Rehaussement de cils",
    );
    await selector.selectOption("salon");
    await page.locator('[data-agenda-format="salon"]').waitFor();
    expect(await noSideScroll(page)).toBe(true);

    const other = await signedInPage(pro.browser, {
      width: 1280,
      appearance: look("studio"),
    });
    try {
      for (const style of ["studio", "carnet", "classique"]) {
        await wear(pro.browser, look(style));
        await other.page.goto(APP + "/app");
        const saved = other.page.getByRole("combobox", {
          name: "Format d’agenda",
        });
        await saved.waitFor();
        expect(await saved.inputValue()).toBe("salon");
        await other.page
          .getByRole("button", { name: "Mois", exact: true })
          .click();
        await other.page
          .getByRole("button", { name: /Lou Visite/ })
          .first()
          .waitFor();
        expect(await noSideScroll(other.page)).toBe(true);
      }
      expect(other.errors).toEqual([]);
    } finally {
      await other.page.context().close();
    }

    await db.query("select public.set_site_plan($1, 'core')", [pro.businessId]);
    await selector.selectOption("visual");
    await page
      .getByRole("alert")
      .filter({ hasText: "Le format n’a pas pu être enregistré" })
      .waitFor();
    expect(await selector.inputValue()).toBe("salon");
    await page.reload();
    expect(await selector.count()).toBe(0);
    expect(errors).toEqual([]);
  } finally {
    await page.context().close();
  }
});
