import { randomUUID } from "node:crypto";
import { expect, inject, it } from "vitest";
import {
  dateInDays,
  everyDay,
  setWeeklyHours,
} from "../integration/support/fixtures";
import { call, launchBrowser } from "./support/browser";
import { HUB_URL, startIngress } from "./support/hub-ingress";
import { APP, db, professionalWithVisit, wear } from "./support/studio";

it("notifies the professional of a public booking once and keeps the read state", async () => {
  const pro = await professionalWithVisit("Maya", "Lou");
  const other = await professionalWithVisit("Sasha", "Camille");
  await wear(pro.browser, "atelier.glass.standard.-.studio");
  await setWeeklyHours(pro.businessId, everyDay(["10:00", "12:30"]));
  const slug = pro.clientEmail.split("@")[0]!;
  const {
    rows: [member],
  } = await db.query<{ id: string }>(
    "select id from public.business_members where business_id = $1",
    [pro.businessId],
  );
  const ingress = await startIngress(inject("e2e").hubProxySecret);
  const browser = await launchBrowser();
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    await context.addCookies(
      [...pro.browser.cookies].map(([name, value]) => ({
        name,
        value,
        url: APP,
      })),
    );
    const staff = await context.newPage();
    const guest = await browser.newPage({ ignoreHTTPSErrors: true });
    await staff.goto(APP + "/app/today");
    const bell = staff.getByRole("button", { name: /^Notifications/ });
    await bell
      .and(staff.getByRole("button", { name: "Notifications, 1 non lue" }))
      .waitFor();

    await guest.goto(HUB_URL + "/b/" + slug);
    const publicBusiness = await call(
      guest,
      "GET",
      "/api/public/businesses/" + slug,
    );
    const serviceId = (
      publicBusiness.body!.data!.services as { id: string }[]
    )[0]!.id;
    const date = dateInDays(10);
    const availability = await call(
      guest,
      "GET",
      `/api/public/businesses/${slug}/availability?serviceId=${serviceId}&date=${date}`,
    );
    const slots = availability.body!.data!.slots as { startsAt: string }[];
    const data = {
      slug,
      serviceId,
      startsAt: slots[0]!.startsAt,
      firstName: "Marie",
      email: `${randomUUID()}@client.test`,
      requestId: randomUUID(),
    };
    const booked = await call(guest, "POST", "/api/bookings", data);
    expect(booked.status, JSON.stringify(booked.body)).toBe(201);
    expect((await call(guest, "POST", "/api/bookings", data)).status).toBe(200);
    const booking = booked.body!.data!.booking as { appointmentId: string };

    const unseen = await other.browser
      .supabase()
      .from("pro_booking_notifications")
      .select("appointment_id")
      .eq("appointment_id", booking.appointmentId);
    expect(unseen.error).toBeNull();
    expect(unseen.data).toEqual([]);
    const forbidden = await other.browser
      .supabase()
      .from("pro_booking_notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("membership_id", member!.id)
      .eq("appointment_id", booking.appointmentId)
      .select("appointment_id");
    expect(forbidden.error).toBeNull();
    expect(forbidden.data).toEqual([]);

    await staff.evaluate(() => window.dispatchEvent(new Event("focus")));
    await staff
      .getByRole("button", { name: "Notifications, 2 non lues" })
      .waitFor();
    await bell.click();
    const panel = staff.getByRole("dialog", { name: "Notifications" });
    const visit = panel.locator(`a[href*="${booking.appointmentId}"]`);
    await visit.waitFor();
    const marked = staff.waitForResponse(
      (response) =>
        response.url().endsWith("/api/dashboard/notifications") &&
        response.request().method() === "PATCH",
    );
    await visit.click();
    expect((await marked).status()).toBe(204);
    await staff.waitForURL(
      (url) => url.searchParams.get("rdv") === booking.appointmentId,
    );
    await staff.reload();
    await staff
      .getByRole("button", { name: "Notifications, 1 non lue" })
      .waitFor();

    // An assigned practitioner reads only the booking she received, in the
    // local time of the establishment, even without admin agenda rights.
    const {
      rows: [practitioner],
    } = await db.query<{ id: string }>(
      "insert into public.business_members (business_id, user_id, role) values ($1, $2, 'practitioner') returning id",
      [pro.businessId, other.browser.member!.userId],
    );
    const {
      rows: [assigned],
    } = await db.query<{ id: string }>(
      `insert into public.appointments
        (business_id, client_id, service_id, starts_at, ends_at, service_name_snapshot,
         duration_minutes_snapshot, price_cents_snapshot, buffer_minutes_snapshot, staff_id)
        select a.business_id, a.client_id, a.service_id, a.starts_at + interval '1 day',
               a.ends_at + interval '1 day', a.service_name_snapshot,
               a.duration_minutes_snapshot, a.price_cents_snapshot, 0, s.id
        from public.appointments a join public.staff_members s
          on s.business_id = a.business_id and s.user_id = $2
        where a.id = $1 returning id`,
      [booking.appointmentId, other.browser.member!.userId],
    );
    const ownFeed = await other.browser
      .supabase()
      .rpc("pro_booking_notification_feed", {
        p_membership_id: practitioner!.id,
      });
    expect(ownFeed.error).toBeNull();
    expect(ownFeed.data).toMatchObject([
      {
        appointment_id: assigned!.id,
        is_read: false,
        starts_at: expect.stringMatching(/T10:00$/),
      },
    ]);
  } finally {
    await browser.close();
    await ingress.stop();
  }
}, 60_000);

it.skipIf(process.env.DASHBOARD_PREVIEW !== "1")(
  "shows a dot or a count with the chosen color in the preview",
  async () => {
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
      });
      await page.goto(APP + "/apercu/dashboard?vue=apparence");
      const bell = page.getByRole("button", {
        name: "Notifications, 2 non lues",
      });
      const badge = bell.locator("span[aria-hidden]");
      expect(await badge.innerText()).toBe("");
      await page
        .locator('input[name="notification-badge"][value="count"]')
        .locator("..")
        .click();
      expect(await badge.innerText()).toBe("2");
      await page.getByLabel("Couleur du badge").fill("#228844");
      expect(
        await badge.evaluate((el) => getComputedStyle(el).backgroundColor),
      ).toBe("rgb(34, 136, 68)");
      await bell.click();
      const panel = page.getByRole("dialog", { name: "Notifications" });
      await panel
        .getByRole("button", { name: "Marquer la liste comme lue" })
        .click();
      await page.keyboard.press("Escape");
      await page
        .getByRole("button", { name: "Notifications", exact: true })
        .waitFor();
    } finally {
      await browser.close();
    }
  },
);
