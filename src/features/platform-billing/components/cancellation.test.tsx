// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import {
  requestCancellationAction,
  undoCancellationAction,
} from "@/features/platform-billing/actions";
import type { Summary } from "@/features/platform-billing/model";

import { CancelSubscription, SubscriptionNotice } from "./cancellation";

vi.mock("@/features/platform-billing/actions", () => ({
  requestCancellationAction: vi.fn(),
  undoCancellationAction: vi.fn(),
}));
const request = vi.mocked(requestCancellationAction);
const undo = vi.mocked(undoCancellationAction);

const active: Summary = {
  plan: "signature",
  cadence: "monthly",
  state: "active",
  revision: 7,
  renewsAt: "2027-01-12T10:00:00Z",
  graceUntil: null,
  cancellation: null,
  upcomingAppointments: 3,
  pending: null,
};
const stopping: Summary = {
  ...active,
  renewsAt: null,
  cancellation: {
    effectiveAt: "2027-01-12T10:00:00Z",
    requestedAt: "2026-12-24T10:00:00Z",
  },
};
const confirm = () =>
  fireEvent.click(screen.getByRole("button", { name: "Résilier" }));

beforeEach(() => {
  request.mockReset();
  undo.mockReset();
});

it("says until when and what stays, and sends nothing before the confirmation", async () => {
  request.mockResolvedValue({ ok: true, data: {} });
  render(<CancelSubscription summary={active} />);
  fireEvent.click(
    screen.getByRole("button", { name: "Résilier mon abonnement" }),
  );
  expect(
    screen.getByText(/Tu gardes Signature jusqu’au 12 janvier 2027/),
  ).toBeTruthy();
  expect(
    screen.getByText(/Tes 3 rendez-vous à venir ne sont pas annulés/),
  ).toBeTruthy();
  expect(request).not.toHaveBeenCalled();
  confirm();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(request).toHaveBeenCalledExactlyOnceWith({
    expectedRevision: 7,
    operationId: expect.any(String),
  });
});

it("a lost answer is asked again as the same operation", async () => {
  request.mockRejectedValueOnce(new Error("offline"));
  request.mockResolvedValue({ ok: true, data: {} });
  render(<CancelSubscription summary={active} />);
  fireEvent.click(
    screen.getByRole("button", { name: "Résilier mon abonnement" }),
  );
  confirm();
  await screen.findByRole("alert");
  confirm();
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  expect(request.mock.calls[1]).toEqual(request.mock.calls[0]);
});

it("resumes until the last day, and no longer offers to stop", async () => {
  undo.mockResolvedValue({ ok: true, data: {} });
  render(
    <>
      <SubscriptionNotice summary={stopping} />
      <CancelSubscription summary={stopping} />
    </>,
  );
  expect(
    screen.queryByRole("button", { name: "Résilier mon abonnement" }),
  ).toBeNull();
  expect(
    screen.getByText("Ton abonnement s’arrête le 12 janvier 2027"),
  ).toBeTruthy();
  fireEvent.click(
    screen.getByRole("button", { name: "Reprendre mon abonnement" }),
  );
  await waitFor(() => expect(undo).toHaveBeenCalledTimes(1));
});

it("a late payment: said, and it can still be stopped", () => {
  render(
    <>
      <SubscriptionNotice
        summary={{
          ...active,
          state: "past_due",
          renewsAt: null,
          graceUntil: "2027-01-20T10:00:00Z",
        }}
      />
      <CancelSubscription
        summary={{ ...active, state: "past_due", renewsAt: null }}
      />
    </>,
  );
  expect(screen.getByText(/Tu gardes tout jusqu’au 20 janvier/)).toBeTruthy();
  fireEvent.click(
    screen.getByRole("button", { name: "Résilier mon abonnement" }),
  );
  expect(screen.getByText(/s’arrête dans l’heure/)).toBeTruthy();
});

it("nothing to say while it runs, nor once it ended", () => {
  const { container, rerender } = render(
    <SubscriptionNotice summary={active} />,
  );
  expect(container.textContent).toBe("");
  rerender(
    <>
      <SubscriptionNotice summary={{ ...stopping, state: "ended" }} />
      <CancelSubscription summary={{ ...active, state: "ended" }} />
    </>,
  );
  expect(container.textContent).toBe("");
});
