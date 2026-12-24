import type { VisitActions } from "@/features/agenda/client/visit-actions";
import type { OnlineMoney } from "@/features/client-payments/contracts";

import { sampleWeek } from "./sample-week";

// Invented visits paid online: the preview cancels, marks an absence and
// takes it back for real, and forgets everything on reload.

const paid: Record<
  string,
  Pick<
    OnlineMoney,
    "label" | "amount" | "refundIfCustomerCancels" | "refundIfAbsent"
  >[]
> = {
  // Half of it kept in time, all of it later.
  "Nadia Haddad": [
    {
      label: "acompte",
      amount: 1800,
      refundIfCustomerCancels: 900,
      refundIfAbsent: 0,
    },
  ],
  // The whole price: a third kept too late.
  "Yasmine Belkacem": [
    {
      label: "total",
      amount: 9500,
      refundIfCustomerCancels: 9500,
      refundIfAbsent: 6650,
    },
  ],
  "Nina Ollivier": [
    {
      label: "arrhes",
      amount: 2000,
      refundIfCustomerCancels: 0,
      refundIfAbsent: 0,
    },
  ],
};

export function sampleVisitActions(): VisitActions {
  const visits = new Map(
    sampleWeek.appointments.map((visit) => [visit.id, visit]),
  );
  let money: OnlineMoney[] = sampleWeek.appointments.flatMap((visit) =>
    (paid[visit.client.displayName] ?? []).map((item, index) => ({
      ...item,
      id: visit.id.replace("-8000-", `-a00${index}-`),
      appointmentId: visit.id,
      live: true,
      state: "held" as const,
      refundCents: null,
      waiting: false,
      feeIfCustomerCancels: null,
      feeIfAbsent: null,
      service: visit.service.name,
      client: visit.client.displayName,
      startsAt: visit.startsAt,
    })),
  );
  const ok = <T>(data: T) =>
    new Promise<{ ok: true; data: T }>((done) =>
      setTimeout(() => done({ ok: true, data }), 350),
    );
  /** What goes back for each payment; 0 leaves it held, as the server does. */
  const giveBack = (id: string, of: (item: OnlineMoney) => number) => {
    money = money.map((item) =>
      item.appointmentId === id && item.state === "held" && of(item) > 0
        ? { ...item, state: "refunding", refundCents: of(item) }
        : item,
    );
  };
  const change = (
    id: string,
    next: Partial<(typeof sampleWeek.appointments)[number]>,
  ) => {
    const visit = visits.get(id)!;
    const changed = { ...visit, ...next, version: visit.version + 1 };
    visits.set(id, changed);
    return ok(changed);
  };
  return {
    getOnlineMoneyAction: (input) => {
      const { appointmentId } = input as { appointmentId: string };
      return ok(money.filter((item) => item.appointmentId === appointmentId));
    },
    cancelAppointmentAction: (input) => {
      const { appointmentId, reason, requestedByClient } = input as {
        appointmentId: string;
        reason?: string;
        requestedByClient: boolean;
      };
      giveBack(appointmentId, (item) =>
        requestedByClient ? item.refundIfCustomerCancels! : item.amount,
      );
      return change(appointmentId, {
        status: "cancelled",
        cancellationReason: reason ?? null,
      });
    },
    setAppointmentStatusAction: (input) => {
      const { appointmentId, status } = input as {
        appointmentId: string;
        status: "confirmed" | "completed" | "no_show";
      };
      if (status === "no_show")
        giveBack(appointmentId, (item) => item.refundIfAbsent!);
      else
        money = money.map((item) =>
          item.appointmentId === appointmentId
            ? { ...item, state: "held", refundCents: null }
            : item,
        );
      return change(appointmentId, { status });
    },
  };
}
