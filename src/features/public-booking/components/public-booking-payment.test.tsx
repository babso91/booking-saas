// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PaymentPolicy, PublicBusiness } from "../client/api";
import { businessToday } from "../client/business-time";
import { readHeldPayment, writeHeldPayment } from "../client/held-payment";
import { amountOf, lateWords } from "../client/payment-terms";
import { PublicBooking } from "./public-booking";

// Paying to book, from what a customer sees. Real components and flow; the
// browser's fetch and Stripe's script are replaced, with their documented
// shapes. No proof that a real Stripe account accepts them.

const SERVICE = "30000000-0000-4000-8000-000000000001";
const CHECKOUT = "40000000-0000-4000-8000-000000000001";
const today = businessToday("Europe/Paris");
const business = {
  slug: "studio-mila",
  name: "Studio Mila",
  description: null,
  location: "Lyon",
  logoPath: null,
  timezone: "Europe/Paris",
  cancellationPolicy: null,
  currency: "EUR",
  slotIntervalMinutes: 15,
  minimumBookingNoticeMinutes: 0,
  today,
  maximumBookingAdvanceDays: 5,
  waitlistEnabled: false,
  clientTerm: "client",
} as PublicBusiness;
const catalog = {
  currency: "EUR",
  groups: [
    {
      category: null,
      services: [
        {
          id: SERVICE,
          name: "Massage",
          description: null,
          durationMinutes: 60,
          priceCents: 8000,
          options: [],
        },
      ],
    },
  ],
};
const deposit: PaymentPolicy = {
  mode: "deposit",
  label: "acompte",
  unit: "percent",
  value: 30,
  revision: "50000000-0000-4000-8000-000000000001",
};
const hold: PaymentPolicy = {
  mode: "card_hold",
  label: "fee",
  unit: "cents",
  value: 2000,
  delayDays: 2,
  automatic: false,
  revision: "50000000-0000-4000-8000-000000000002",
};
const slot = {
  startsAt: `${today}T12:00:00.000Z`,
  endsAt: `${today}T13:00:00.000Z`,
  localStartsAt: `${today}T14:00`,
  localEndsAt: `${today}T15:00`,
};

type Answer = { status?: number; data?: unknown; code?: string };
const respond = ({ status = 200, data, code }: Answer) =>
  Promise.resolve(
    new Response(
      JSON.stringify(code ? { error: { code, message: "x" } } : { data }),
      { status: code ? 409 : status },
    ),
  );
const server = {
  policy: vi.fn<() => Answer>(),
  checkout: vi.fn<(body: Record<string, unknown>) => Answer>(),
  status: vi.fn<() => Answer>(),
  release: vi.fn<(body: Record<string, unknown>) => Answer>(),
  booking: vi.fn<() => Answer>(),
};
const stripe = {
  open: vi.fn<(key: string, options: object) => void>(),
  confirmPayment: vi.fn<(options: object) => Promise<unknown>>(),
  confirmSetup: vi.fn<(options: object) => Promise<unknown>>(),
};
const succeeded = { paymentIntent: { status: "succeeded" } };
let lasts = 600_000;

beforeEach(() => {
  lasts = 600_000;
  window.sessionStorage.clear();
  server.policy.mockReset().mockReturnValue({ data: deposit });
  server.checkout.mockReset().mockImplementation((body) => ({
    data: {
      checkoutId: CHECKOUT,
      account: "acct_test",
      amount: body.acceptedCents,
      mode: server.policy().data === hold ? "card_hold" : "deposit",
      expiresAt: new Date(Date.now() + lasts).toISOString(),
      clientSecret: "secret_test",
    },
  }));
  server.status
    .mockReset()
    .mockReturnValue({ data: { state: "confirmed", appointmentId: "a1" } });
  server.release.mockReset().mockReturnValue({ data: { released: true } });
  server.booking.mockReset().mockReturnValue({ code: "payment_required" });
  stripe.open.mockReset();
  stripe.confirmPayment.mockReset().mockResolvedValue(succeeded);
  stripe.confirmSetup
    .mockReset()
    .mockResolvedValue({ setupIntent: { status: "succeeded" } });
  globalThis.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const { pathname } = new URL(String(input), "http://localhost");
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (pathname.endsWith("/policy")) return respond(server.policy());
    if (pathname.endsWith("/checkout")) return respond(server.checkout(body));
    if (pathname.endsWith("/release")) return respond(server.release(body));
    if (pathname.endsWith("/status")) return respond(server.status());
    if (pathname === "/api/bookings") return respond(server.booking());
    return respond({
      data: {
        date: today,
        timezone: "Europe/Paris",
        slots: [slot],
        days: [{ date: today, slots: [slot] }],
        quote: {
          serviceName: "Massage",
          durationMinutes: 60,
          priceCents: 8000,
          currency: "EUR",
          options: [],
        },
      },
    });
  }) as unknown as typeof fetch;
  Object.assign(window, {
    Stripe: (key: string, options: object) => {
      stripe.open(key, options);
      return {
        elements: () => ({
          create: () => ({
            mount: () => {},
            destroy: () => {},
            on: (event: string, handler: () => void) => {
              if (event === "ready") queueMicrotask(handler);
            },
          }),
        }),
        confirmPayment: stripe.confirmPayment,
        confirmSetup: stripe.confirmSetup,
      };
    },
  });
  // jsdom has no canvas: the fields keep Stripe's own colours.
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  Reflect.deleteProperty(window, "Stripe");
});

const page = (cardKey: string | null = "pk_test_x") =>
  render(
    <PublicBooking
      business={business}
      catalog={catalog}
      cardKey={cardKey}
      initialServiceId={SERVICE}
    />,
  );
const press = async (name: string | RegExp) => {
  const button = await screen.findByRole("button", { name });
  await waitFor(() => expect(button).toHaveProperty("disabled", false));
  await act(async () => {
    fireEvent.click(button);
  });
};
async function toReview() {
  await press(/14:00/);
  fireEvent.change(await screen.findByLabelText(/^Prénom/), {
    target: { value: "Inès" },
  });
  fireEvent.change(screen.getByLabelText(/^Email/), {
    target: { value: "ines@exemple.fr" },
  });
  await press("Continuer");
  await screen.findByRole("heading", { name: "Vérifiez et confirmez" });
}
async function toCard() {
  await toReview();
  fireEvent.click(await screen.findByRole("checkbox"));
  await press(/^Continuer vers/);
  await screen.findByRole("heading", { name: /^Payer|^Enregistrer/ });
}

describe("amounts and words", () => {
  it("the server's amount, or none when the rule does not fit the price", () => {
    expect(amountOf(deposit, 8000)).toBe(2400);
    expect(amountOf({ ...deposit, value: 35 }, 4510)).toBe(1579);
    expect(amountOf(hold, 1999)).toBeNull();
    expect(amountOf({ ...deposit, value: 1 }, 4000)).toBeNull();
    expect([lateWords(1), lateWords(2), lateWords(5)]).toEqual([
      "moins de 24 h avant",
      "moins de 48 h avant",
      "moins de 5 jours avant",
    ]);
  });
});

describe("paying to book", () => {
  it("her terms, her agreement, her card, then the salon's confirmation", async () => {
    page();
    // Known before she fills anything.
    expect(
      await screen.findByText(/Un acompte de 24,00.* vous sera demandé/),
    ).toBeTruthy();
    await toReview();
    expect(await screen.findByText("Acompte à régler")).toBeTruthy();
    expect(screen.getByText(/Il vous restera 56,00/)).toBeTruthy();
    // Without her agreement, nothing leaves.
    await press("Continuer vers le paiement");
    expect(screen.getByRole("alert").textContent).toMatch(/Cochez/);
    expect(server.checkout).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("checkbox"));
    await press("Continuer vers le paiement");
    expect(server.checkout.mock.calls[0]![0]).toMatchObject({
      revision: deposit.revision,
      acceptedCents: 2400,
      accepted: true,
      booking: { serviceId: SERVICE, expectedPriceCents: 8000 },
    });
    await waitFor(() =>
      expect(stripe.open).toHaveBeenCalledWith("pk_test_x", {
        stripeAccount: "acct_test",
        locale: "fr",
      }),
    );
    await press(/^Payer 24,00/);
    await screen.findByRole("heading", { name: "Rendez-vous confirmé" });
    expect(screen.getByText("Acompte payé")).toBeTruthy();
    expect(stripe.confirmPayment).toHaveBeenCalledTimes(1);
    expect(server.booking).not.toHaveBeenCalled();
    expect(readHeldPayment(business.slug)).toBeNull();
  });

  it("a card kept: nothing taken today, said so, and never « remboursable »", async () => {
    server.policy.mockReturnValue({ data: hold });
    const { container } = page();
    await toReview();
    await screen.findByText("Débité aujourd’hui");
    expect(container.textContent).toMatch(/moins de 48 h avant/);
    expect(container.textContent).toMatch(/si Studio Mila le décide/);
    expect(container.textContent).not.toMatch(/remboursable/i);
    expect(screen.getByText(/compté sur la date d’origine/)).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox"));
    await press("Continuer vers ma carte");
    await press("Enregistrer ma carte");
    await screen.findByRole("heading", { name: "Rendez-vous confirmé" });
    expect(stripe.confirmSetup).toHaveBeenCalledTimes(1);
    expect(stripe.confirmPayment).not.toHaveBeenCalled();
  });

  it("moving wins no new delay: said only when the delay changes what goes back", async () => {
    const first = page();
    await toReview();
    await screen.findByText("Acompte à régler");
    expect(screen.queryByText(/compté sur la date d’origine/)).toBeNull();
    first.unmount();
    window.sessionStorage.clear();
    server.policy.mockReturnValue({
      data: { ...deposit, keepOnTime: 0, keepLate: 100 },
    });
    page();
    await toReview();
    expect(
      await screen.findByText(/compté sur la date d’origine/),
    ).toBeTruthy();
  });

  it("a refused card is tried again on the same checkout", async () => {
    stripe.confirmPayment.mockResolvedValueOnce({
      error: { type: "card_error", message: "Votre carte a été refusée." },
    });
    page();
    await toCard();
    await press(/^Payer 24,00/);
    expect(await screen.findByText("Votre carte a été refusée.")).toBeTruthy();
    expect(server.status).not.toHaveBeenCalled();
    await press(/^Payer 24,00/);
    await screen.findByRole("heading", { name: "Rendez-vous confirmé" });
    expect(server.checkout).toHaveBeenCalledTimes(1);
  });

  it("an unreadable answer may have paid: only the server is asked, and going back is closed", async () => {
    stripe.confirmPayment.mockRejectedValueOnce(new Error("network"));
    let answer: (value: Answer) => void = () => {};
    page();
    await toCard();
    const real = globalThis.fetch;
    globalThis.fetch = vi.fn((input, init) =>
      String(input).endsWith("/status")
        ? new Promise<Answer>((done) => (answer = done)).then(respond)
        : real(input, init),
    ) as typeof fetch;
    await press(/^Payer 24,00/);
    expect(await screen.findByText("Paiement envoyé")).toBeTruthy();
    expect(readHeldPayment(business.slug)?.sent).toBe("maybe");
    expect(screen.queryByText(/Revenir à la vérification/)).toBeNull();
    await act(async () =>
      answer({ data: { state: "confirmed", appointmentId: "a1" } }),
    );
    await screen.findByRole("heading", { name: "Rendez-vous confirmé" });
  });

  it("reloaded after paying: opens on the answer, without another checkout", async () => {
    const first = page();
    await toCard();
    const held = readHeldPayment(business.slug)!;
    expect(JSON.stringify(held)).not.toContain("secret_test");
    first.unmount();
    writeHeldPayment(business.slug, { ...held, sent: "yes" });
    page();
    await screen.findByRole("heading", { name: "Rendez-vous confirmé" });
    expect(screen.getByText("Massage")).toBeTruthy();
    expect(server.checkout).toHaveBeenCalledTimes(1);
  });

  it("reloaded before paying: her slot is offered back, on the same request", async () => {
    const first = page();
    await toCard();
    first.unmount();
    page();
    await press("Reprendre le paiement");
    await screen.findByRole("heading", { name: "Payer l’acompte" });
    const [a, b] = server.checkout.mock.calls.map(([body]) => body);
    expect(b).toEqual(a);
  });

  async function correctEmail() {
    await press("Revenir à la vérification");
    await press("Modifier mes coordonnées");
    fireEvent.change(await screen.findByLabelText(/^Email/), {
      target: { value: "ines.b@exemple.fr" },
    });
    await press("Continuer");
    await press("Continuer vers le paiement");
  }
  const requestIds = () =>
    server.checkout.mock.calls.map(
      ([body]) => (body.booking as { requestId: string }).requestId,
    );

  it("her details corrected after the slot was held: the first one is let go, then a new request", async () => {
    page();
    await toCard();
    expect(server.release).not.toHaveBeenCalled();
    await correctEmail();
    await screen.findByRole("heading", { name: "Payer l’acompte" });
    const [first, second] = requestIds();
    expect(server.release.mock.calls).toEqual([
      [{ checkoutId: CHECKOUT, requestId: first }],
    ]);
    expect(second).not.toBe(first);
  });

  it("not let go: no second checkout, unless the first turns out paid", async () => {
    server.release.mockReturnValue({ data: { released: false } });
    server.status.mockReturnValueOnce({
      data: { state: "pending", appointmentId: null },
    });
    page();
    await toCard();
    await correctEmail();
    expect(await screen.findByText(/n’a pas pu être libéré/)).toBeTruthy();
    expect(server.checkout).toHaveBeenCalledTimes(1);
    await press("Laisser ce créneau");
    await screen.findByRole("heading", { name: "Rendez-vous confirmé" });
    expect(server.checkout).toHaveBeenCalledTimes(1);
  });

  it("the slot left on purpose is freed; a reload never frees it", async () => {
    const first = page();
    await toCard();
    first.unmount();
    page();
    await screen.findByText("Reprendre le paiement");
    expect(server.release).not.toHaveBeenCalled();
    await press("Laisser ce créneau");
    await waitFor(() => expect(readHeldPayment(business.slug)).toBeNull());
    expect(server.release).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Reprendre le paiement")).toBeNull();
  });

  it("a late confirmation never invites to pay again", async () => {
    server.status.mockReturnValue({
      data: { state: "pending", appointmentId: null },
    });
    page();
    await toCard();
    vi.useFakeTimers();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Payer 24,00/ }));
      await vi.advanceTimersByTimeAsync(130_000);
    });
    expect(screen.getByText(/Ne payez pas une deuxième fois/)).toBeTruthy();
    expect(screen.queryByText("Reprendre avec ma carte")).toBeNull();
    expect(server.checkout).toHaveBeenCalledTimes(1);
  });

  it("paid too late: no appointment, no promise of a date", async () => {
    server.status.mockReturnValue({
      data: { state: "refund_due", appointmentId: null },
    });
    page();
    await toCard();
    await press(/^Payer 24,00/);
    await screen.findByRole("heading", { name: "Rien n’a été réservé" });
    expect(screen.getByText(/doit vous être rendue/)).toBeTruthy();
  });

  it("the slot let go before she pays: said, then a new request", async () => {
    lasts = 15_100;
    page();
    await toReview();
    fireEvent.click(await screen.findByRole("checkbox"));
    await press(/^Continuer vers/);
    expect(await screen.findByText("Le créneau n’est plus gardé")).toBeTruthy();
    expect(stripe.confirmPayment).not.toHaveBeenCalled();
    lasts = 600_000;
    await press("Choisir un créneau");
    await press(/14:00/);
    await press(/^Continuer vers/);
    await screen.findByRole("heading", { name: "Payer l’acompte" });
    const ids = server.checkout.mock.calls.map(
      ([body]) => (body.booking as { requestId: string }).requestId,
    );
    expect(ids[1]).not.toBe(ids[0]);
  });

  it("a rule set since she arrived: refused, read again, shown", async () => {
    server.policy.mockReturnValueOnce({ code: "booking_unavailable" });
    page();
    await toReview();
    await press("Confirmer la réservation");
    expect(
      await screen.findByText("Une étape de plus pour réserver"),
    ).toBeTruthy();
    expect(await screen.findByText("Acompte à régler")).toBeTruthy();
  });

  it("no card can be asked here: said at once, nothing filled for nothing", async () => {
    page(null);
    expect(await screen.findByText(/Pas de réservation en ligne/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /14:00/ })).toBeNull();
  });
});
