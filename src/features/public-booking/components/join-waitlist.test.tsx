// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { waitlistRequestSchema } from "@/features/waitlist-server/schemas";
import type { PublicTravelConfigDto } from "@/features/travel-zones/schemas/travel";

import type { PublicBusiness } from "../client/api";
import { addDays, businessToday } from "../client/business-time";
import { waitlistDays, windowsOf } from "../client/waitlist";
import { PublicBooking } from "./public-booking";

vi.mock("server-only", () => ({}));

const TZ = "Europe/Paris";
const SERVICE = "30000000-0000-4000-8000-000000000001";
const today = businessToday(TZ);
const business: PublicBusiness = {
  slug: "atelier-nord",
  name: "Atelier Nord",
  description: null,
  location: null,
  logoPath: null,
  timezone: TZ,
  cancellationPolicy: null,
  currency: "EUR",
  slotIntervalMinutes: 15,
  minimumBookingNoticeMinutes: 0,
  today,
  maximumBookingAdvanceDays: 30,
  waitlistEnabled: true,
  clientTerm: "client",
  requireClientPhone: false,
};
const service = {
  id: SERVICE,
  name: "Révision",
  description: null,
  durationMinutes: 60,
  priceCents: 5000,
  options: [],
};
const catalog = {
  currency: "EUR",
  groups: [{ category: null, services: [service] }],
};

const signUp = vi.fn<(body: unknown) => Response | Promise<Response>>();
let policy: unknown;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

beforeEach(() => {
  sessionStorage.clear();
  policy = { mode: "none" };
  signUp.mockReset();
  signUp.mockImplementation(() => json({ data: { activeUntil: today } }, 201));
  globalThis.fetch = vi.fn(async (input, init) => {
    const url = new URL(String(input), "http://localhost");
    if (url.pathname === "/api/waitlist/requests")
      return signUp(JSON.parse(String(init?.body)));
    if (url.pathname.endsWith("/policy")) return json({ data: policy });
    return json({
      data: {
        date: url.searchParams.get("date"),
        timezone: TZ,
        slots: [],
        days: [],
        quote: { ...service, serviceName: service.name, currency: "EUR" },
      },
    });
  }) as typeof fetch;
});
afterEach(cleanup);

const ENTRY = "Me prévenir si une place se libère";
const openSlots = async (props = {}) => {
  render(<PublicBooking business={business} catalog={catalog} {...props} />);
  fireEvent.click(screen.getByRole("button", { name: /Révision/ }));
  await screen.findByRole("heading", { name: "Choisissez un créneau" });
};
const fill = () => {
  fireEvent.change(screen.getByLabelText(/^Prénom/), {
    target: { value: " Sam " },
  });
  fireEvent.change(screen.getByLabelText(/^Email/), {
    target: { value: "Sam@Exemple.fr" },
  });
};
const send = () =>
  fireEvent.click(
    screen.getByRole("button", { name: "M’inscrire sur la liste" }),
  );

it("asks for the day she was looking at, once she agreed, and says to confirm", async () => {
  await openSlots();
  fireEvent.click(await screen.findByRole("button", { name: ENTRY }));
  send();
  expect(signUp).not.toHaveBeenCalled();
  expect(screen.getByText(/Cochez cette case/)).toBeTruthy();
  fill();
  fireEvent.click(screen.getByRole("checkbox"));
  send();
  expect(await screen.findByText(/confirmez sous 24 h/)).toBeTruthy();
  const body = signUp.mock.calls[0]![0];
  // What the route itself accepts.
  expect(waitlistRequestSchema.parse(body)).toMatchObject({
    businessSlug: "atelier-nord",
    serviceId: SERVICE,
    windows: [{ localDate: today, startMinute: 0, endMinute: 1440 }],
    anyTime: false,
    firstName: "Sam",
    email: "sam@exemple.fr",
  });
});

it("a lost answer: the same request goes again under the same id", async () => {
  await openSlots();
  fireEvent.click(await screen.findByRole("button", { name: ENTRY }));
  fireEvent.click(screen.getByRole("button", { name: /N’importe quand/ }));
  fill();
  fireEvent.click(screen.getByRole("checkbox"));
  signUp.mockImplementationOnce(() => Promise.reject(new TypeError("lost")));
  send();
  await screen.findByText(/ne sera pas enregistrée deux fois/);
  // Folded and opened again meanwhile.
  fireEvent.click(screen.getByRole("button", { name: ENTRY }));
  fireEvent.click(screen.getByRole("button", { name: ENTRY }));
  fireEvent.click(screen.getByRole("button", { name: /N’importe quand/ }));
  fireEvent.click(screen.getByRole("checkbox"));
  send();
  await screen.findByText(/confirmez sous 24 h/);
  const [first, second] = signUp.mock.calls;
  expect(second).toEqual(first);
  expect(first![0]).toMatchObject({ anyTime: true, windows: [] });
});

it("never proposed where it leads nowhere: list closed, paid online, at home", async () => {
  const absent = async () => {
    await screen.findByText(/Aucun créneau disponible/);
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining("/policy"),
        expect.anything(),
      ),
    );
    await new Promise((resolve) => setTimeout(resolve));
    expect(screen.queryByRole("button", { name: ENTRY })).toBeNull();
    cleanup();
    sessionStorage.clear();
  };
  await openSlots({ business: { ...business, waitlistEnabled: false } });
  await absent();
  await openSlots({
    travelConfig: {
      enabled: true,
      mobileServiceIds: [SERVICE],
    } as unknown as PublicTravelConfigDto,
  });
  await absent();
  policy = {
    mode: "deposit",
    label: "acompte",
    unit: "percent",
    value: 30,
    revision: "r",
  };
  await openSlots({ cardKey: "pk_test_x" });
  await absent();
});

it("in the Studio: tried to its end, nothing sent", async () => {
  await openSlots({ preview: true });
  fireEvent.click(await screen.findByRole("button", { name: ENTRY }));
  fill();
  fireEvent.click(screen.getByRole("checkbox"));
  send();
  expect(await screen.findByText(/rien n’a été envoyé/)).toBeTruthy();
  expect(signUp).not.toHaveBeenCalled();
});

it("keeps within what the server takes", () => {
  const bookable = Array.from({ length: 31 }, (_, i) => addDays(today, i));
  expect(waitlistDays(bookable).at(-1)).toBe(addDays(today, 14));
  expect(waitlistDays(bookable.slice(0, 3))).toHaveLength(3);
  expect(
    windowsOf(
      ["2027-01-05", "2027-01-04"],
      "evening",
      TZ,
      new Date("2027-01-04T16:59:00Z"),
    ),
  ).toEqual([
    { localDate: "2027-01-04", startMinute: 1080, endMinute: 1440 },
    { localDate: "2027-01-05", startMinute: 1080, endMinute: 1440 },
  ]);
  // 12:00 in Paris: today's morning is over, tomorrow's is not.
  const noon = new Date("2027-01-04T11:00:00Z");
  expect(windowsOf(["2027-01-04"], "morning", TZ, noon)).toEqual([]);
  expect(
    windowsOf(["2027-01-04", "2027-01-05"], "morning", TZ, noon),
  ).toHaveLength(1);
});
