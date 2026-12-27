import { beforeEach, expect, it, vi } from "vitest";

import { readPageStop } from "./page-stop";
import { sendTrialEmails } from "./trial-email";

const { stripe, summary } = vi.hoisted(() => ({
  stripe: vi.fn(),
  summary: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/env/server", () => ({ getStripeEnv: stripe }));
vi.mock("./actions", () => ({ getBillingSummaryAction: summary }));
vi.mock("@/features/notifications/transport", () => ({
  getEmailTransport: () => ({ transport: {}, from: "h@h.test" }),
}));

const trial = (days: number) => {
  const endsAt = new Date(Date.now() + days * 86_400_000).toISOString();
  summary.mockResolvedValue({
    ok: true,
    data: {
      state: "active",
      bookingStopsAt: endsAt,
      trial: { state: "running", endsAt, chargesImmediately: false },
    },
  });
};
beforeEach(() => stripe.mockReturnValue(null));

it("before Stripe is connected, no one is pressed to pay, by the box or by email", async () => {
  trial(2);
  expect(await readPageStop("owner")).toBeNull();
  const rpc = vi.fn();
  expect(await sendTrialEmails({ rpc } as never)).toBe(0);
  expect(rpc).not.toHaveBeenCalled();
});

it("a page that stopped is still said, without promising it can be paid", async () => {
  trial(-1);
  const stop = await readPageStop("owner");
  expect(stop?.urgency).toBe("closed");
  expect(stop?.text).toContain("ouvrent bientôt");
  expect(stop?.action).toBe("Voir");
});

it("once connected, says the days left", async () => {
  stripe.mockReturnValue({});
  trial(2);
  expect((await readPageStop("owner"))?.daysLeft).toBe(2);
});
