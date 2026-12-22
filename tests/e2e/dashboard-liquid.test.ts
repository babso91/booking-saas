import { afterAll, beforeAll, expect, it } from "vitest";
import type { Browser, Page } from "playwright";
import { APP, db, professionalWithVisit, wear } from "./support/studio";
import { capture } from "./support/capture";
import { launchBrowser } from "./support/browser";

let browser: Browser;
beforeAll(async () => {
  browser = await launchBrowser();
});
afterAll(async () => {
  await browser?.close();
});

async function select(page: Page, group: string, value: string) {
  const option = page.locator(
    'input[name="' + group + '"][value="' + value + '"]',
  );
  await option.locator("..").click();
}

it("retains glass, colour and navigation for a professional after a reload, with keyboard and reduced motion", async () => {
  const pro = await professionalWithVisit("Soline", "Lina");
  await wear(pro.browser, "atelier.glass.standard.c9384b.studio");
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  try {
    await context.addCookies(
      [...pro.browser.cookies].map(([name, value]) => ({
        name,
        value,
        url: APP,
      })),
    );
    const page = await context.newPage();
    await page.goto(APP + "/app/settings/appearance");
    await select(page, "lighting", "dark");
    await select(page, "backdrop", "universe");
    await select(page, "navigation", "beam");
    await page.waitForFunction(
      () =>
        document.querySelector(".format-tabs[data-format=beam]") &&
        ![...document.querySelectorAll('[role="status"]')].some((el) =>
          el.textContent?.includes("Enregistrement…"),
        ),
    );
    await page.reload();
    const nav = page.getByRole("navigation", { name: "Navigation principale" });
    await nav.locator('[href="/app"]').focus();
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => url.pathname === "/app");
    await page.waitForSelector(
      "html[data-glass][data-tabs=beam][data-scenery=universe]",
    );
    expect(
      await nav
        .getByRole("link", { name: "Agenda", exact: true })
        .getAttribute("aria-current"),
    ).toBe("page");
    expect(
      await page
        .locator("html")
        .evaluate((el) => getComputedStyle(el).colorScheme),
    ).toBe("dark");
    expect(
      await page
        .locator("html")
        .evaluate((el) =>
          getComputedStyle(el)
            .getPropertyValue("--glass-tint")
            .trim()
            .toUpperCase(),
        ),
    ).toBe("#C9384B");
    await nav.getByRole("button", { name: "Plus" }).focus();
    await page.keyboard.press("Enter");
    const panel = page.getByRole("dialog");
    await panel.waitFor();
    expect(
      await panel.evaluate((el) => el.hasAttribute("data-from-control")),
    ).toBe(false);
    await page.keyboard.press("Escape");
    await panel.waitFor({ state: "detached" });
    expect(
      await nav
        .getByRole("button", { name: "Plus" })
        .evaluate((el) => document.activeElement === el),
    ).toBe(true);
    await page.goBack();
    await page.waitForURL(/settings\/appearance/);
  } finally {
    await context.close();
  }
}, 60000);

it.skipIf(process.env.DASHBOARD_PREVIEW !== "1")(
  "lets an anonymous visitor compare every universe and tab shape in the connected preview",
  async () => {
    const page = await browser.newPage({
      viewport: { width: 375, height: 812 },
    });
    try {
      await page.goto(APP + "/apercu/dashboard?vue=apparence");
      for (const variant of ["wave", "beam", "rise", "orbit"]) {
        await select(page, "navigation", variant);
        expect(
          await page.locator(".format-tabs").getAttribute("data-format"),
        ).toBe(variant);
        const rail = page.locator(".format-tabs .tab-base");
        expect(
          await rail.evaluate((el) => getComputedStyle(el).backdropFilter),
        ).toContain("#hg-liquid-control");
        expect(
          await rail.evaluate((el) => getComputedStyle(el, "::before").filter),
        ).toContain("#hg-liquid-control");
      }
      for (const style of ["classique", "carnet", "ecrin", "studio"]) {
        await select(page, "style", style);
        const nav = page.locator(".format-tabs");
        await nav.getByRole("link", { name: "Aujourd’hui" }).click();
        const brief = page.getByRole("region", { name: "Ta journée en bref" });
        await brief.getByText("Temps libre à 14:45 · 15 min").waitFor();
        await capture(page, `pro aujourd-hui ${style} mobile`);
        if (style === "studio") {
          await page
            .getByRole("link", { name: "Voir le rendez-vous", exact: true })
            .click();
          await page.getByRole("dialog", { name: "Rendez-vous" }).waitFor();
          await page.goBack();
          await page
            .getByRole("region", { name: "Ta journée en bref" })
            .waitFor();
        }
        await nav.getByRole("link", { name: "Agenda", exact: true }).click();
        await page.waitForURL(/vue=agenda/);
        await nav.getByRole("button", { name: "Plus" }).click();
        const sheet = page.getByRole("dialog");
        await sheet.waitFor();
        expect(await sheet.getAttribute("data-from-control")).toBe("");
        await sheet.getByRole("link", { name: "Apparence" }).click();
        await page.getByRole("heading", { name: "Apparence" }).waitFor();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
      }
      await select(page, "navigation", "original");
      expect(
        await page
          .locator(".glass-studio-dock")
          .evaluate((el) => getComputedStyle(el).backdropFilter),
      ).toContain("#hg-liquid-control");
      await page
        .getByRole("navigation", { name: "Navigation principale" })
        .getByRole("link", { name: "Agenda", exact: true })
        .click();
      await page.waitForURL(/vue=agenda/);
      await page.goBack();
      await page.waitForURL(/vue=apparence/);
      await page.reload();
      expect(
        await page
          .locator("input[name=navigation][value=original]")
          .isChecked(),
      ).toBe(true);
    } finally {
      await page.close();
    }
  },
  60000,
);

it.skipIf(process.env.DASHBOARD_PREVIEW !== "1")(
  "moves the original Studio pill from the last selected tab when the preview goes back",
  async () => {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    try {
      await page.goto(APP + "/apercu/dashboard?onglets=original");
      const nav = page.getByRole("navigation", {
        name: "Navigation principale",
      });
      const today = nav.getByRole("link", { name: "Aujourd’hui", exact: true });
      const clients = nav.getByRole("link", { name: "Clientes", exact: true });
      const current = page.locator("[aria-current=page]");

      await today.and(current).waitFor();
      await clients.click();
      await clients.and(current).waitFor();
      await page.waitForFunction(
        () =>
          !document.getAnimations().some((a) => a.id === "pro-room-indicator"),
      );

      await page.goBack();
      await today.and(current).waitFor();
      const motion = await today.evaluate((link) => {
        const pill = link.querySelector<HTMLElement>(".pro-room-indicator");
        const animation = pill
          ?.getAnimations()
          .find((a) => a.id === "pro-room-indicator");
        const frames = (
          animation?.effect as KeyframeEffect | undefined
        )?.getKeyframes();
        if (!frames || !pill) return null;
        const from = new DOMMatrix(String(frames[0]?.transform));
        const stretch = new DOMMatrix(String(frames[1]?.transform));
        return { from: from.e, scale: from.a, stretch: stretch.a };
      });
      expect(motion?.from).toBeGreaterThan(100);
      expect(motion?.stretch).toBeGreaterThan(motion?.scale ?? 1);
    } finally {
      await page.close();
    }
  },
);

it.skipIf(process.env.DASHBOARD_PREVIEW !== "1")(
  "carries the selected date across the agenda strip in every universe",
  async () => {
    for (const style of ["studio", "classique", "ecrin", "carnet"]) {
      for (const width of [390, 1280]) {
        const page = await browser.newPage({
          viewport: { width, height: 844 },
        });
        try {
          await page.goto(
            APP +
              "/apercu/dashboard?vue=agenda&jour=2026-10-28&apparence=atelier.glass.standard.-." +
              style,
          );
          const strip = page.getByRole("group", {
            name: "Jours de la semaine",
          });
          const wednesday = strip.getByRole("button", {
            name: /mercredi 28 octobre 2026/,
          });
          const saturday = strip.getByRole("button", {
            name: /samedi 31 octobre 2026/,
          });
          const from = () =>
            strip.locator(".agenda-day-indicator").evaluate((indicator) => {
              const effect = indicator
                .getAnimations()
                .find((a) => a.id === "agenda-day-indicator")?.effect;
              const frame = (
                effect as KeyframeEffect | undefined
              )?.getKeyframes()[0];
              return frame ? new DOMMatrix(String(frame.transform)).e : null;
            });
          await wednesday.waitFor();
          await saturday.press("Enter");
          expect(await saturday.getAttribute("aria-pressed")).toBe("true");
          expect(await from()).toBeLessThan(-50);
          await page.waitForFunction(
            () =>
              !document
                .getAnimations()
                .some((a) => a.id === "agenda-day-indicator"),
          );
          await wednesday.click();
          expect(await wednesday.getAttribute("aria-pressed")).toBe("true");
          expect(await from()).toBeGreaterThan(50);
          await page.emulateMedia({ reducedMotion: "reduce" });
          await page.waitForFunction(
            () => matchMedia("(prefers-reduced-motion: reduce)").matches,
          );
          await saturday.click();
          expect(await saturday.getAttribute("aria-pressed")).toBe("true");
          expect(await from()).toBeNull();
        } finally {
          await page.close();
        }
      }
    }
  },
  60000,
);

it.skipIf(process.env.DASHBOARD_PREVIEW !== "1")(
  "opens the appointment on an opaque surface and exposes the preview edit form",
  async () => {
    const page = await browser.newPage({
      viewport: { width: 960, height: 850 },
    });
    const writes: string[] = [];
    page.on("request", (request) => {
      if (request.headers()["next-action"]) writes.push(request.url());
    });
    try {
      await page.goto(APP + "/apercu/dashboard?onglets=original");
      await page.locator("html[data-glass]").waitFor({ state: "attached" });
      const visit = page.getByRole("link", {
        name: "Voir le rendez-vous",
        exact: true,
      });
      await visit.click();
      const dialog = page.getByRole("dialog", {
        name: "Rendez-vous",
        exact: true,
      });
      await dialog.getByText("Sarah Benali", { exact: true }).waitFor();

      const drawing = await dialog.evaluate((panel) => ({
        opacity: getComputedStyle(panel).opacity,
        background: getComputedStyle(panel).backgroundColor,
        oldRoom: document
          .getAnimations()
          .some(
            (a) =>
              a instanceof CSSAnimation &&
              a.animationName.startsWith("pro-room-"),
          ),
        morph: panel.getAnimations().some((a) => a.id === "pro-sheet-morph"),
      }));
      expect(drawing).toMatchObject({
        opacity: "1",
        oldRoom: false,
        morph: true,
      });
      expect(drawing.background).toMatch(/^rgb\(/);

      await dialog
        .getByRole("button", { name: "Modifier", exact: true })
        .click();
      const edit = page.getByRole("dialog", {
        name: "Modifier le rendez-vous",
      });
      await edit.waitFor();
      expect(
        await edit.getByRole("button", { name: "Enregistrer" }).isDisabled(),
      ).toBe(true);
      await edit.getByRole("button", { name: "Changer", exact: true }).click();
      await edit
        .getByRole("searchbox", { name: "Rechercher une cliente" })
        .fill("Léa");
      await edit.getByRole("button", { name: "Léa Fontaine" }).click();
      await edit.getByRole("button", { name: "Retour", exact: true }).click();
      await dialog.getByText("Sarah Benali", { exact: true }).waitFor();
      await page.goBack();
      await visit.waitFor();
      expect(await page.getByRole("dialog").count()).toBe(0);
      expect(writes).toEqual([]);
    } finally {
      await page.close();
    }
  },
);

it.skipIf(process.env.DASHBOARD_PREVIEW !== "1")(
  "applies the same optics to service cards, client cards and dialog surfaces",
  async () => {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    const surface = (element: Element) => ({
      lens: getComputedStyle(element, "::before").filter,
      rim: getComputedStyle(element, "::after").maskImage,
    });
    const preview = APP + "/apercu/dashboard?fond=plain&vue=";
    try {
      await page.goto(preview + "prestations");
      const service = page.getByRole("button", {
        name: "Pose volume",
        exact: true,
      });
      const lens = page.locator("#hg-liquid-panel");
      await lens.locator("feImage[href]").waitFor({ state: "attached" });
      expect(await lens.getAttribute("primitiveUnits")).toBe(
        "objectBoundingBox",
      );
      const glass = await service.evaluate(surface);
      expect(glass.lens).toContain("#hg-liquid-");
      expect(glass.rim).toContain("linear-gradient");
      expect(
        await page
          .locator(".glass-ground")
          .evaluate((el) => getComputedStyle(el).backgroundImage),
      ).toBe("none");

      await service.click();
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      expect(await dialog.evaluate(surface)).toMatchObject({
        lens: expect.stringContaining("#hg-liquid-"),
        rim: expect.stringContaining("linear-gradient"),
      });

      await page.goto(preview + "clientes");
      const client = page.getByRole("link", {
        name: "Sarah Benali",
        exact: true,
      });
      expect(await client.evaluate(surface)).toMatchObject({
        lens: expect.stringContaining("#hg-liquid-"),
        rim: expect.stringContaining("linear-gradient"),
      });
      await page.emulateMedia({ forcedColors: "active" });
      expect(
        await client.evaluate((el) => getComputedStyle(el, "::before").display),
      ).toBe("none");
    } finally {
      await page.close();
    }
  },
);

it("keeps the client anchor through the real profile load and back to a filtered directory", async () => {
  const pro = await professionalWithVisit("Soline", "Lina");
  await wear(pro.browser, "atelier.light.standard.-.studio");
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  try {
    await context.addCookies(
      [...pro.browser.cookies].map(([name, value]) => ({
        name,
        value,
        url: APP,
      })),
    );
    const page = await context.newPage();
    await page.addInitScript(() => {
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (frames, options) {
        if (
          typeof options === "object" &&
          (options as KeyframeAnimationOptions).id === "pro-client-travel"
        ) {
          const root = document.documentElement;
          root.dataset.clientMoves = String(
            Number(root.dataset.clientMoves ?? 0) + 1,
          );
        }
        return animate.call(this, frames, options);
      };
    });
    await page.goto(APP + "/app/clients?q=Lina");
    const row = page.getByRole("link", { name: /Lina Visite/ });
    await row.press("Enter");
    await page
      .getByRole("heading", { name: "Lina Visite", exact: true })
      .waitFor();
    await page.waitForSelector("html[data-client-moves='1']", {
      state: "attached",
    });
    await page
      .getByRole("main")
      .getByRole("link", { name: "Clientes", exact: true })
      .click();
    await page.waitForURL(/clients\?q=Lina/);
    await row.waitFor();
    await page.waitForSelector("html[data-client-moves='2']", {
      state: "attached",
    });
    await page.waitForFunction(() =>
      document.activeElement?.matches("a[data-client-origin]"),
    );
    expect(await row.evaluate((el) => document.activeElement === el)).toBe(
      true,
    );
  } finally {
    await context.close();
  }
}, 60000);

it.skipIf(process.env.DASHBOARD_PREVIEW !== "1")(
  "reveals both palettes in the regular modes and in Glass, with an instant reduced-motion option",
  async () => {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    try {
      await page.goto(
        APP +
          "/apercu/dashboard?vue=apparence&apparence=atelier.light.standard.-.studio",
      );
      for (const [group, tone] of [
        ["mode", "dark"],
        ["mode", "light"],
        ["mode", "glass"],
        ["lighting", "dark"],
        ["lighting", "light"],
      ] as const) {
        await select(page, group, tone);
        if (tone === "glass") {
          await page.locator("html[data-glass]").waitFor({ state: "attached" });
          continue;
        }
        await page.waitForFunction((tone) => {
          const root = document.documentElement;
          const style = getComputedStyle(root, "::view-transition-new(root)");
          return (
            root.dataset.themeReveal === tone &&
            root.matches(":active-view-transition") &&
            style.animationName === "theme-ink" &&
            style.maskImage.includes("#hg-theme-ink")
          );
        }, tone);
        const contour = await page
          .locator("#hg-theme-ink path")
          .getAttribute("d");
        await page.waitForFunction((previous) => {
          const path = document.querySelector("#hg-theme-ink path");
          return path && path.getAttribute("d") !== previous;
        }, contour);
        await page
          .locator("html[data-theme-reveal]")
          .waitFor({ state: "detached" });
        expect(
          await page
            .locator("html")
            .evaluate((el) => getComputedStyle(el).colorScheme),
        ).toBe(tone);
        expect(
          await page
            .locator(`input[name="${group}"][value="${tone}"]`)
            .isChecked(),
        ).toBe(true);
      }
      await select(page, "backdrop", "universe");
      await page.waitForFunction(
        () =>
          document.documentElement.dataset.themeReveal === "backdrop" &&
          document.documentElement.matches(":active-view-transition"),
      );
      await page
        .locator("html[data-theme-reveal]")
        .waitFor({ state: "detached" });
      expect(await page.locator("html").getAttribute("data-scenery")).toBe(
        "universe",
      );
      expect(await page.locator("#hg-theme-ink").count()).toBe(0);

      await page.emulateMedia({ reducedMotion: "reduce" });
      await select(page, "lighting", "dark");
      expect(await page.locator("html[data-theme-reveal]").count()).toBe(0);
      expect(
        await page
          .locator("html")
          .evaluate((el) => getComputedStyle(el).colorScheme),
      ).toBe("dark");
    } finally {
      await page.close();
    }
  },
);

it("shows the next attainable loyalty reward using her real balance and active rewards", async () => {
  const pro = await professionalWithVisit("Anaïs", "Camille");
  await db.query(
    "update public.loyalty_programs set active = true where business_id = $1",
    [pro.businessId],
  );
  await db.query(
    `insert into public.rewards (business_id, name, points_required, reward_type, reward_value, currency, active)
     values ($1, 'Petite remise en pause', 15, 'fixed_discount', 300, 'EUR', false),
            ($1, 'Remise de 5 €', 50, 'fixed_discount', 500, 'EUR', true),
            ($1, 'Remise de 10 €', 100, 'fixed_discount', 1000, 'EUR', true)`,
    [pro.businessId],
  );
  const visit = await db.query<{ client_id: string }>(
    "select client_id from public.appointments where business_id = $1 and id = $2",
    [pro.businessId, pro.appointmentId],
  );
  const clientId = visit.rows[0]!.client_id;
  const adjustment = await pro.browser.supabase().rpc("loyalty_adjust_points", {
    p_business_id: pro.businessId,
    p_client_id: clientId,
    p_request_id: crypto.randomUUID(),
    p_points_delta: 10,
    p_reason: "Geste fidélité",
  });
  expect(adjustment.error).toBeNull();

  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  try {
    await wear(pro.browser, "lin.glass.standard.-.carnet");
    await context.addCookies(
      [...pro.browser.cookies].map(([name, value]) => ({
        name,
        value,
        url: APP,
      })),
    );
    const page = await context.newPage();
    await page.goto(APP + "/app/clients/" + clientId);
    await page.getByRole("tab", { name: "Dossier" }).click();
    const target = page.getByText(/Il manque 40 points pour « Remise de 5 € »/);
    await target.scrollIntoViewIfNeeded({ timeout: 10000 });
    const fidelity = page.getByRole("region", { name: "Fidélité" });
    const gift = fidelity
      .getByRole("button", { name: "Attribuer une récompense" })
      .locator("svg[width='17']");
    expect(
      await gift.evaluate((icon) => getComputedStyle(icon).backgroundColor),
    ).toBe("rgba(0, 0, 0, 0)");
    expect(
      await fidelity.evaluate(
        (card) => getComputedStyle(card, "::before").filter,
      ),
    ).toContain("#hg-liquid-panel");
    await capture(page, "pro fidelite prochaine recompense mobile");

    const credit = await pro.browser.supabase().rpc("loyalty_adjust_points", {
      p_business_id: pro.businessId,
      p_client_id: clientId,
      p_request_id: crypto.randomUUID(),
      p_points_delta: 90,
      p_reason: "Geste fidélité complémentaire",
    });
    expect(credit.error).toBeNull();
    await page.reload();
    await page.getByRole("tab", { name: "Dossier" }).click();
    await page.getByText("2 récompenses accessibles avec ce solde.").waitFor();
    await page
      .getByRole("button", { name: /Préparer l’attribution de Remise de 10 €/ })
      .click();
    const review = page.getByRole("dialog", {
      name: "Confirmer l’attribution",
    });
    await review
      .getByRole("button", { name: "Attribuer (−100 points)" })
      .waitFor();
    expect(await review.getByText("0 point", { exact: true }).count()).toBe(1);
    await capture(page, "pro fidelite confirmation accessible mobile");
    await page.keyboard.press("Escape");
    await review.waitFor({ state: "hidden" });
    expect(await page.getByText("100 points", { exact: true }).count()).toBe(1);

    await db.query(
      "update public.rewards set active = false where business_id = $1",
      [pro.businessId],
    );
    await page.reload();
    await page.getByRole("tab", { name: "Dossier" }).click();
    await page.getByRole("link", { name: "Gérer les récompenses" }).waitFor();
    expect(
      await page
        .getByRole("button", { name: "Attribuer une récompense" })
        .isDisabled(),
    ).toBe(true);
    expect(
      await page
        .getByRole("button", { name: /Préparer l’attribution de/ })
        .count(),
    ).toBe(0);
  } finally {
    await context.close();
  }
}, 30000);

it("prepares a manual visit from the available time without booking it", async () => {
  const pro = await professionalWithVisit("Anaïs", "Camille");
  await db.query(
    `update public.businesses
     set timezone = case
       when extract(hour from now() at time zone 'Europe/Paris') >= 21
       then 'America/Los_Angeles'
       else 'Europe/Paris'
     end
     where id = $1`,
    [pro.businessId],
  );
  await db.query(
    `insert into public.business_hours (business_id, weekday, starts_at, ends_at)
     select $1, day, '00:00', '23:59' from generate_series(0, 6) day`,
    [pro.businessId],
  );
  await wear(pro.browser, "atelier.glass.standard.-.studio");
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  try {
    await context.addCookies(
      [...pro.browser.cookies].map(([name, value]) => ({
        name,
        value,
        url: APP,
      })),
    );
    const page = await context.newPage();
    await page.goto(APP + "/app/today");
    const action = page.getByRole("link", { name: /^Noter à [0-9:]+$/ });
    const requested = new URL((await action.getAttribute("href"))!, APP);
    const date = requested.searchParams.get("date");
    const time = requested.searchParams.get("heure");
    expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(time).toMatch(/^\d{2}:\d{2}$/);
    await action.click();
    const form = page.getByRole("dialog", { name: "Nouveau rendez-vous" });
    await form.getByLabel("Heure", { exact: true }).waitFor();
    expect(await form.getByLabel("Date", { exact: true }).inputValue()).toBe(
      date,
    );
    expect(await form.getByLabel("Heure", { exact: true }).inputValue()).toBe(
      time,
    );
    await capture(page, "pro agenda depuis le temps libre mobile");
    await page.keyboard.press("Escape");
    await form.waitFor({ state: "hidden" });
    expect(new URL(page.url()).searchParams.get("date")).toBe(date);
    const { rows } = await db.query<{ count: number }>(
      "select count(*)::int as count from public.appointments where business_id = $1",
      [pro.businessId],
    );
    expect(rows[0]!.count).toBe(1);
  } finally {
    await context.close();
  }
}, 30000);
