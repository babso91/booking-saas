// @vitest-environment jsdom
import {
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BalanceDto } from "@/features/client-payments/contracts";
import type { CardAnswer } from "@/features/public-booking/client/card-fields";

import {
  ACCOUNT,
  B1,
  appointment,
  business,
  fail,
  fakeApi,
  ok,
  profile,
} from "../testing/fake-api";
import { HubAppointmentDetail } from "./appointment-detail";
import { HubRoot } from "./hub-shell";

configure({ asyncUtilTimeout: 4000 });
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

/** What Stripe answers: her card, and a payment opened earlier. */
const stripe = vi.hoisted(() => ({
  card: vi.fn<() => Promise<CardAnswer>>(),
  gone: vi.fn<() => Promise<boolean>>(),
}));
vi.mock("@/features/public-booking/client/card-fields", () => ({
  cleanAddress: () => {},
  alreadyPaid: stripe.gone,
  openCardFields: async ({ onReady }: { onReady: () => void }) => {
    onReady();
    return { confirm: stripe.card, destroy: () => {} };
  },
}));

const started = new Date(Date.now() - 30 * 60_000).toISOString();
const due: BalanceDto = {
  totalCents: 9500,
  dueCents: 6650,
  paidCents: 0,
  refunding: false,
  refundedCents: 0,
  refundedByHandCents: 0,
  ifCancelled: null,
  feeIfCancelled: null,
};
const settled = { ...due, dueCents: null, paidCents: 6650 };
const SENT = "client-hub-balance:a1";

let api: ReturnType<typeof fakeApi>;
let balance: BalanceDto;
const posts = () => api.to(/\/balance$/, "POST");

function visit(
  startsAt = started,
  cancellable = false,
  status: "confirmed" | "cancelled" = "confirmed",
) {
  api.on(
    "GET",
    /\/appointments\/a1$/,
    ok({
      ...appointment("a1", startsAt, "Pose volume russe"),
      priceCents: 9500,
      business: {
        ...business(B1, "Studio Mila"),
        cancellationPolicy: null,
      },
      status,
      ...(cancellable
        ? {
            actions: {
              version: 1,
              cancel: { allowed: true, deadlineAt: startsAt, reason: null },
              reschedule: {
                allowed: false,
                deadlineAt: null,
                reason: "policy_unavailable",
              },
            },
          }
        : {}),
    }),
  );
}
const show = (cardKey: string | null = "pk_test_exemple") =>
  render(
    <HubRoot>
      <HubAppointmentDetail
        businessId={B1}
        appointmentId="a1"
        cardKey={cardKey}
      />
    </HubRoot>,
  );
const payButton = () => screen.findByRole("button", { name: /^Payer 66,50/ });

/** The card form, once it can be sent: before, it ignores the click. */
const cardForm = async () => {
  const note = await screen.findByText(/Carte traitée par Stripe/);
  const form = note.closest("form")!;
  await waitFor(() =>
    expect(form.querySelector("button")!.disabled).toBe(false),
  );
  return form;
};

beforeEach(() => {
  sessionStorage.clear();
  balance = due;
  stripe.card.mockReset().mockResolvedValue({ status: "accepted" });
  stripe.gone.mockReset().mockResolvedValue(false);
  api = fakeApi()
    .on(
      "GET",
      /\/me$/,
      ok(profile("camille@exemple.fr", [business(B1, "Studio Mila")])),
    )
    .on("GET", /\/balance$/, () => ok(balance))
    .on("POST", /\/balance$/, () =>
      ok({
        paymentId: "p1",
        account: "acct_1",
        amount: 6650,
        clientSecret: "secret",
      }),
    )
    .install();
  visit();
});
afterEach(() => vi.useRealTimers());

describe("the rest of a visit, paid from her space", () => {
  it("what is known, what is left; paid only once the server says so", async () => {
    show();
    const button = await payButton();
    expect(posts()).toHaveLength(0);
    fireEvent.click(button);
    const card = await cardForm();
    expect(posts()[0]!.body).toEqual({ acceptedCents: 6650 });
    expect(screen.getByText(/^28,50/)).toBeTruthy();

    fireEvent.submit(card);
    expect(await screen.findByText("Paiement envoyé")).toBeTruthy();
    // Stripe said yes to the browser: nothing is called paid for that.
    expect(screen.queryByText(/Réglé en ligne/)).toBeNull();
    expect(sessionStorage.getItem(SENT)).toBe("1");

    balance = settled;
    expect(
      await screen.findByRole("heading", { name: /^Réglé en ligne 66,50/ }),
    ).toBeTruthy();
    expect(sessionStorage.getItem(SENT)).toBeNull();
    expect(screen.queryByRole("button", { name: /Payer/ })).toBeNull();
  });

  it("a refused card says so, and may be tried again", async () => {
    stripe.card.mockResolvedValue({ status: "refused", message: "Expirée." });
    show();
    fireEvent.click(await payButton());
    const card = await cardForm();
    fireEvent.submit(card);
    expect(await screen.findByText("Expirée.")).toBeTruthy();
    expect(sessionStorage.getItem(SENT)).toBeNull();
    expect(await payButton()).toBeTruthy();
  });

  it("back with a card already sent: checked, never asked a second time", async () => {
    sessionStorage.setItem(SENT, "1");
    stripe.gone.mockResolvedValue(true);
    show();
    expect(await screen.findByText("Paiement envoyé")).toBeTruthy();
    expect(screen.queryByText(/Carte traitée par Stripe/)).toBeNull();
    expect(stripe.card).not.toHaveBeenCalled();
  });

  it("settled on the spot while her card gave no sure answer: the wait stops", async () => {
    stripe.card.mockResolvedValue({ status: "unknown" });
    show();
    fireEvent.click(await payButton());
    const card = await cardForm();
    balance = { ...due, dueCents: null };
    fireEvent.submit(card);
    expect(
      await screen.findByText("Il n’y a plus rien à régler en ligne"),
    ).toBeTruthy();
    // Nobody knows: never « rien n’a été débité ».
    expect(screen.getByText(/Si un débit apparaît/)).toBeTruthy();
    expect(screen.queryByText(/Un instant/)).toBeNull();
  });

  it("another amount than the one shown is read again, nothing opens", async () => {
    show();
    const button = await payButton();
    api.on("POST", /\/balance$/, fail("stale_payment", 409));
    balance = { ...due, dueCents: 5000 };
    fireEvent.click(button);
    expect(await screen.findByText("Le montant a changé")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Payer 50,00/ })).toBeTruthy();
  });

  it("an answer served for another account is never shown", async () => {
    api.on("GET", /\/balance$/, {
      ...ok({ ...due, dueCents: 1234 }),
      account: `${ACCOUNT}-other`,
    });
    show();
    // Said once it was checked again and still disagrees.
    expect(
      await screen.findByText(/Impossible de savoir s’il reste/),
    ).toBeTruthy();
    expect(screen.queryByText(/12,34/)).toBeNull();
  });

  it("a payment that went back is said", async () => {
    balance = { ...due, dueCents: null, refunding: true };
    show();
    expect(
      await screen.findByText("Un remboursement est en route"),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Payer/ })).toBeNull();
  });

  it("before cancelling, what comes back is read, then said", async () => {
    const ahead = new Date(Date.now() + 3 * 86_400_000).toISOString();
    balance = {
      ...due,
      dueCents: null,
      ifCancelled: { refundCents: 1425, keptCents: 1425 },
    };
    visit(ahead, true);
    api.on("POST", /\/cancel$/, () => {
      visit(ahead, false, "cancelled");
      balance = { ...balance, ifCancelled: null, refunding: true };
      return ok({});
    });
    show();
    fireEvent.click(
      await screen.findByRole("button", { name: "Annuler ce rendez-vous" }),
    );
    const confirm = () =>
      screen.getByRole("button", { name: "Confirmer l’annulation" });
    // Nothing is confirmed while the sum is not known.
    expect(confirm().hasAttribute("disabled")).toBe(true);
    expect(await screen.findByText("Gardé par Studio Mila")).toBeTruthy();
    expect(screen.getAllByText(/^14,25/)).toHaveLength(2);
    fireEvent.click(confirm());
    expect(
      await screen.findByText("Un remboursement est en route"),
    ).toBeTruthy();
  });

  it("a card kept: the fee said before cancelling, never as certain", async () => {
    const ahead = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const ask = async () =>
      fireEvent.click(
        await screen.findByRole("button", { name: "Annuler ce rendez-vous" }),
      );
    balance = { ...due, dueCents: null, feeIfCancelled: 2000 };
    visit(ahead, true);
    const first = show();
    await ask();
    expect(
      await screen.findByText(/20,00.*pourront être prélevés/),
    ).toBeTruthy();
    first.unmount();
    balance = { ...balance, feeIfCancelled: 0 };
    show();
    await ask();
    expect(await screen.findByText(/rien ne sera prélevé/)).toBeTruthy();
  });

  it("a sum given back is said on the cancelled visit", async () => {
    balance = { ...due, dueCents: null, refundedCents: 1425 };
    visit(started, false, "cancelled");
    show();
    expect(
      await screen.findByRole("heading", {
        name: /^Rendu sur votre carte 14,25/,
      }),
    ).toBeTruthy();
  });

  it("handed over by the professional: the card is never named for that part", async () => {
    balance = {
      ...due,
      dueCents: null,
      refundedCents: 2850,
      refundedByHandCents: 1425,
    };
    visit(started, false, "cancelled");
    show();
    expect(
      await screen.findByRole("heading", { name: /^Déjà rendu 28,50/ }),
    ).toBeTruthy();
    expect(
      screen.getByText(/Dont 14,25.*sur votre carte et 14,25.*en espèces/),
    ).toBeTruthy();
  });

  it("without Stripe here, nothing is asked", async () => {
    show(null);
    await screen.findByRole("heading", { name: "Pose volume russe" });
    expect(api.to(/\/balance$/)).toHaveLength(0);
  });
});
