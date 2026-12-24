import type { VisitActions } from "@/features/agenda/client/visit-actions";
import type { OnlineMoney } from "@/features/client-payments/contracts";

import type { SeriesPreview } from "@/features/appointment-series/data";
import type {
  SeriesCommitInput,
  SeriesPreviewInput,
} from "@/features/appointment-series/schemas";
import { addDaysToLocalDate } from "@/lib/time/local-date";

import { sampleInstant, sampleWeek } from "./sample-week";

// Invented visits paid online, or with a card kept: the preview cancels, marks an absence and
// takes it back for real, and forgets everything on reload.

const card = (amount: number, feeIfCustomerCancels: number) => ({
  label: "fee" as const,
  state: "card" as const,
  amount,
  feeIfCustomerCancels,
  feeIfAbsent: amount,
});
const paid: Record<
  string,
  (Pick<OnlineMoney, "label" | "amount"> & Partial<OnlineMoney>)[]
> = {
  // A card kept: too late to cancel for free, then still in time.
  "Rose Aubert": [card(2400, 2400)],
  "Jade Fournier": [card(2850, 0)],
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
      id: visit.id.replace("-8000-", `-a00${index}-`),
      appointmentId: visit.id,
      live: true,
      state: "held" as const,
      refundCents: null,
      waiting: false,
      contact: null,
      refundIfCustomerCancels: null,
      refundIfAbsent: null,
      feeIfCustomerCancels: null,
      feeIfAbsent: null,
      ...item,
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
      return ok(
        money.filter(
          (item) =>
            item.appointmentId === appointmentId &&
            // As the server does: a card is of use while the visit stands.
            (item.state !== "card" ||
              visits.get(appointmentId)!.status === "confirmed"),
        ),
      );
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
          item.appointmentId === appointmentId && item.state === "refunding"
            ? { ...item, state: "held", refundCents: null }
            : item,
        );
      return change(appointmentId, { status });
    },
    // Repeated visits are read and refused as the server does (the second
    // date is always taken here); the sample agenda itself does not move.
    previewSeriesAction: (input) => {
      const { serviceId, firstLocalStart, repeatEveryWeeks, end } =
        input as SeriesPreviewInput;
      const visit = [...visits.values()].find(
        (item) => item.service.id === serviceId,
      )!;
      const [day, time] = firstLocalStart.split("T") as [string, string];
      const preview: SeriesPreview = {
        previewVersion: crypto.randomUUID(),
        timeZone: "Europe/Paris",
        quote: {
          serviceName: visit.service.name,
          durationMinutes: visit.durationMinutes,
          priceCents: visit.priceCents,
        },
        occurrences: Array.from(
          { length: "count" in end ? end.count : 1 },
          (_, index) => {
            const date = addDaysToLocalDate(day, index * repeatEveryWeeks * 7);
            return {
              key: `o${index + 1}`,
              requestedLocalStart: `${date}T${time}:00`,
              utcCandidates: [sampleInstant(date, time)],
              state:
                index > 0 && index * repeatEveryWeeks >= 52
                  ? "outside_horizon"
                  : index === 1
                    ? "conflict"
                    : "available",
            };
          },
        ),
      };
      return ok(preview);
    },
    commitSeriesAction: (input) =>
      ok({
        seriesId: crypto.randomUUID(),
        appointmentIds: (input as SeriesCommitInput).selected.map(() =>
          crypto.randomUUID(),
        ),
      }),
  };
}
