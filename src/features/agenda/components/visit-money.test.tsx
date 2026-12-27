// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { OnlineMoney } from "@/features/client-payments/contracts";
import { sampleWeek } from "@/features/dashboard/fixtures/sample-week";

import {
  VisitActionsContext,
  type VisitActions,
} from "../client/visit-actions";
import { AppointmentDetails } from "./appointment-details";

const visit = sampleWeek.appointments.find(
  (item) => item.source === "public" && item.status === "confirmed",
)!;
const held: OnlineMoney = {
  id: "50000000-0000-4000-8000-000000000001",
  appointmentId: visit.id,
  label: "acompte",
  amount: 2850,
  live: true,
  state: "held",
  refundCents: null,
  waiting: false,
  refundIfCustomerCancels: 1425,
  refundIfAbsent: 0,
  feeIfCustomerCancels: null,
  feeIfAbsent: null,
  service: visit.service.name,
  client: visit.client.displayName,
  contact: null,
  startsAt: visit.startsAt,
};
const ok = <T,>(data: T) => ({ ok: true as const, data });

function open(
  read: () => Promise<unknown> = async () => ok([held]),
  appointment = visit,
) {
  const cancel = vi.fn(async (input: unknown) => {
    void input;
    return ok({ ...appointment, status: "cancelled", version: 2 });
  });
  const money = vi.fn(read);
  const updated = vi.fn();
  render(
    <VisitActionsContext
      value={
        {
          getOnlineMoneyAction: money,
          cancelAppointmentAction: cancel,
          setAppointmentStatusAction: vi.fn(),
        } as unknown as VisitActions
      }
    >
      <AppointmentDetails
        appointment={appointment}
        zone={null}
        onEdit={() => {}}
        onUpdated={updated}
        onRefresh={async () => null}
        onRepeated={() => {}}
      />
    </VisitActionsContext>,
  );
  return { cancel, money, updated };
}
const ask = () =>
  fireEvent.click(
    screen.getByRole("button", { name: "Annuler le rendez-vous" }),
  );
const confirm = () =>
  fireEvent.click(
    screen.getAllByRole("button", { name: "Annuler le rendez-vous" }).at(-1)!,
  );

describe("cancelling a visit paid online", () => {
  it("asks who cancels, chooses nothing, and says what each answer does", async () => {
    const { cancel, updated } = open();
    expect(await screen.findByText("Payé en ligne")).toBeTruthy();
    ask();
    const me = await screen.findByRole("radio", { name: /C’est moi.*28,50/ });
    const them = screen.getByRole("radio", {
      name: new RegExp(`${visit.client.displayName}.*14,25.*gardes 14,25`),
    });
    expect((me as HTMLInputElement).checked).toBe(false);
    expect((them as HTMLInputElement).checked).toBe(false);

    confirm();
    expect(screen.getByRole("alert").textContent).toBe(
      "Dis d’abord qui annule.",
    );
    expect(cancel).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(me);

    fireEvent.click(them);
    confirm();
    await waitFor(() => expect(updated).toHaveBeenCalled());
    expect(cancel.mock.calls[0]![0]).toMatchObject({
      requestedByClient: true,
    });
  });

  it("arrhes: the other half of the double is said, only when the pro cancels", async () => {
    open(async () => ok([{ ...held, label: "arrhes" }]));
    ask();
    expect(
      await screen.findByRole("radio", {
        name: /C’est moi.*loi demande le double/,
      }),
    ).toBeTruthy();
  });

  it("unread, it says so and still asks who", async () => {
    const { cancel } = open(async () => ({
      ok: false,
      error: { code: "internal", message: "" },
    }));
    ask();
    expect(
      await screen.findByText(/Impossible de voir ce qui a été payé en ligne/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: /C’est moi/ }));
    confirm();
    await waitFor(() => expect(cancel).toHaveBeenCalled());
  });

  it("given back in part, it says what is still kept", async () => {
    open(async () => ok([{ ...held, state: "refunded", refundCents: 1000 }]));
    expect(
      await screen.findByText(/10,00.*rendus, 18,50.*gardés/),
    ).toBeTruthy();
  });

  const card = (feeIfCustomerCancels: number): OnlineMoney => ({
    ...held,
    label: "fee",
    state: "card",
    amount: 2400,
    refundIfCustomerCancels: null,
    refundIfAbsent: null,
    feeIfCustomerCancels,
    feeIfAbsent: 2400,
  });

  it("a card kept is never called paid; too late, who cancels is asked", async () => {
    const { cancel } = open(async () => ok([card(2400)]));
    expect(await screen.findByText("Carte enregistrée")).toBeTruthy();
    expect(screen.queryByText("Payé en ligne")).toBeNull();
    ask();
    expect(
      await screen.findByRole("radio", { name: /C’est moi.*Aucuns frais/ }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("radio", { name: /Rien ne part tout seul.*24,00/ }),
    );
    confirm();
    await waitFor(() => expect(cancel).toHaveBeenCalled());
    expect(cancel.mock.calls[0]![0]).toMatchObject({ requestedByClient: true });
  });

  it("a card kept, still in time: nothing to ask", async () => {
    const { cancel } = open(async () => ok([card(0)]));
    expect(await screen.findByText(/sans frais pour l’instant/)).toBeTruthy();
    ask();
    await waitFor(() => {
      confirm();
      expect(cancel).toHaveBeenCalled();
    });
    expect(screen.queryByText("Qui annule ?")).toBeNull();
  });

  it("nothing paid online: nothing is asked, nor read for a visit noted by hand", async () => {
    const { cancel, money } = open(undefined, { ...visit, source: "manual" });
    ask();
    expect(screen.queryByText("Qui annule ?")).toBeNull();
    confirm();
    await waitFor(() => expect(cancel).toHaveBeenCalled());
    expect(cancel.mock.calls[0]![0]).toMatchObject({
      requestedByClient: false,
    });
    expect(money).not.toHaveBeenCalled();
  });
});
