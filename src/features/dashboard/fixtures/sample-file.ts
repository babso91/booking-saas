import type { ClientActions } from "@/features/crm/client/client-actions";
import type { PhoneSuggestionDto } from "@/features/crm/schemas/phone-suggestion";
import type {
  AppointmentSummaryDto,
  AppointmentTimelineEvent,
  BusinessInstantDto,
  ClientNoteDto,
  ClientRecordDto,
  ClientTimelineEvent,
  DirectoryClientDto,
} from "@/features/crm/types";

import { sampleTiers } from "./sample-loyalty";
import { SAMPLE_TODAY, sampleInstant, sampleWeek } from "./sample-week";

// An invented customer's file, kept in memory: the preview writes notes and
// edits the record for real, and forgets everything on reload.

type Data<Name extends keyof ClientActions> = Extract<
  Awaited<ReturnType<ClientActions[Name]>>,
  { ok: true }
>["data"];
const ok = <T>(data: T) => ({ ok: true as const, data });
const refused = {
  ok: false as const,
  error: {
    code: "internal" as const,
    message: "Pas disponible dans l’aperçu.",
  },
};

const NOW = `${SAMPLE_TODAY}T14:05`;
const TIMEZONE = "Europe/Paris";
const instant = (local: string): BusinessInstantDto => ({
  at: sampleInstant(local.slice(0, 10), local.slice(11, 16)),
  local,
  occurrence: null,
});
const daysBefore = (date: string, days: number) =>
  new Date(Date.parse(`${date}T12:00Z`) - days * 86_400_000)
    .toISOString()
    .slice(0, 10);

const NOTES = [
  "Préfère les rendez-vous du matin. Toujours cinq minutes d’avance.",
  "Peau sensible : garder le produit doux de la dernière fois.",
];

/** One customer's file: her visits spread at her own pace. */
export function sampleFileActions(client: DirectoryClientDto): ClientActions {
  const seed = [...client.id].reduce(
    (sum, letter) => sum + letter.charCodeAt(0),
    0,
  );
  const pace = 21 + (seed % 4) * 7;
  const services = sampleWeek.appointments.map(
    ({ service, durationMinutes }) => ({ ...service, durationMinutes }),
  );
  const service = services[seed % services.length]!;
  const last = client.lastCompletedVisitAt?.local.slice(0, 10);
  const visit = (
    id: string,
    startsAt: string,
    minutes: number,
    status: AppointmentSummaryDto["status"],
    name: string,
  ): AppointmentSummaryDto => {
    const end = Number(startsAt.slice(11, 13)) * 60 + minutes;
    const pad = (value: number) => String(value).padStart(2, "0");
    return {
      id,
      status,
      startsAt: instant(startsAt),
      endsAt: instant(
        `${startsAt.slice(0, 10)}T${pad(Math.floor(end / 60))}:${pad(end % 60)}`,
      ),
      service: { id: `service-${name}`, name, durationMinutes: minutes },
      price: { amountCents: 6500 + (seed % 4) * 500, currency: "EUR" },
    };
  };
  const event = (
    appointment: AppointmentSummaryDto,
  ): AppointmentTimelineEvent => ({
    kind: "appointment",
    id: `appointment:${appointment.id}`,
    occurredAt: appointment.startsAt,
    appointment: {
      ...appointment,
      source: seed % 2 ? "public" : "manual",
      completedAt:
        appointment.status === "completed" ? appointment.endsAt : null,
      cancellationReason:
        appointment.status === "cancelled" ? "Empêchement au travail" : null,
      contact: {
        firstName: client.firstName,
        lastName: client.lastName,
        email: client.email,
        phone: client.phone,
      },
    },
  });
  const past: ClientTimelineEvent[] = last
    ? Array.from({ length: client.completedCount }, (_, index) =>
        event(
          visit(
            `${client.id}-${index}`,
            `${daysBefore(last, index * pace)}T10:00`,
            service.durationMinutes,
            "completed",
            index % 4 === 2
              ? services[(seed + 1) % services.length]!.name
              : service.name,
          ),
        ),
      )
    : [];
  if (last && client.completedCount > 4)
    past.push(
      event(
        visit(
          `${client.id}-cancelled`,
          `${daysBefore(last, pace * 2 + 9)}T16:00`,
          60,
          "cancelled",
          service.name,
        ),
      ),
      {
        kind: "loyalty",
        id: `loyalty:${client.id}`,
        occurredAt: instant(`${last}T11:30`),
        entry: {
          id: `loyalty-${client.id}`,
          type: "appointment_completed",
          pointsDelta: 10,
          reason: "",
          appointmentId: `${client.id}-0`,
          redemption: null,
        },
      },
    );
  const upcoming = client.nextAppointment
    ? [
        visit(
          client.nextAppointment.id,
          client.nextAppointment.startsAt.local,
          service.durationMinutes,
          "confirmed",
          service.name,
        ),
      ]
    : [];
  const write = (id: string, content: string, at: string): ClientNoteDto => ({
    id,
    clientId: client.id,
    content,
    version: 1,
    edited: false,
    createdAt: instant(at),
    updatedAt: instant(at),
    createdBy: null,
    updatedBy: null,
  });
  let notes = last
    ? NOTES.slice(0, 1 + (seed % 2)).map((content, index) =>
        write(
          `${client.id}-note-${index}`,
          content,
          `${daysBefore(last, index * pace * 3)}T11:45`,
        ),
      )
    : [];
  // One file in three was given a number online that it does not have yet.
  let given: PhoneSuggestionDto | null =
    seed % 3 === 0
      ? {
          phone: "06 39 98 07 21",
          givenAt: sampleInstant(daysBefore(SAMPLE_TODAY, 9), "21:12"),
          source: "appointment",
          sourceId: "7c0f4a10-0000-4000-8000-000000000001",
          startsAt: sampleInstant(SAMPLE_TODAY, "16:15"),
        }
      : null;
  let record: ClientRecordDto = {
    id: client.id,
    displayName: client.displayName,
    firstName: client.firstName,
    lastName: client.lastName,
    email: client.email,
    phone: client.phone,
    version: 1,
    createdAt: client.createdAt.at,
    updatedAt: client.createdAt.at,
  };
  let hub = false;
  const access = (): Data<"getClientHubAccessAction"> => ({
    clientId: client.id,
    granted: hub,
    email: hub ? record.email : null,
    grantedAt: hub ? instant(NOW).at : null,
    withdrawn: false,
  });

  return {
    getClientProfileAction: async () =>
      ok({
        asOf: instant(NOW).at,
        timezone: TIMEZONE,
        client: {
          ...record,
          createdAt: client.createdAt,
        },
        overview: {
          completedCount: client.completedCount,
          cancelledCount: client.completedCount > 4 ? 1 : 0,
          noShowCount: 0,
          pastConfirmedCount: 0,
          upcomingCount: upcoming.length,
          firstCompletedVisitAt: last
            ? instant(
                `${daysBefore(last, (client.completedCount - 1) * pace)}T10:00`,
              )
            : null,
          lastCompletedVisitAt: client.lastCompletedVisitAt,
          favoriteService: last
            ? {
                serviceId: `service-${service.name}`,
                currentName: service.name,
                active: true,
                completedCount: Math.ceil(client.completedCount * 0.75),
              }
            : null,
          completedServiceValue: last
            ? [
                {
                  amountCents: client.completedCount * 7200,
                  currency: "EUR",
                  appointmentCount: client.completedCount,
                },
              ]
            : [],
        },
        nextAppointment: upcoming[0] ?? null,
        upcoming,
      }),
    listClientTimelineAction: async (input) => {
      const { cursor, limit } = input as { cursor?: string; limit: number };
      const from = Number(cursor ?? 0);
      const all = [
        ...past,
        ...notes.map((note): ClientTimelineEvent => ({
          kind: "note",
          id: `note:${note.id}`,
          occurredAt: note.createdAt,
          note,
        })),
      ].sort((a, b) => b.occurredAt.at.localeCompare(a.occurredAt.at));
      return ok({
        asOf: instant(NOW).at,
        timezone: TIMEZONE,
        events: all.slice(from, from + limit),
        nextCursor: from + limit < all.length ? String(from + limit) : null,
      });
    },
    listClientNotesAction: async (input) =>
      ok({
        timezone: TIMEZONE,
        legacyNotes: null,
        notes: notes.slice(0, (input as { limit: number }).limit),
        nextCursor: null,
      }),
    createClientNoteAction: async (input) => {
      const { content, requestId } = input as Record<string, string>;
      const note = write(requestId!, content!, NOW);
      notes = [note, ...notes];
      return ok({ note, created: true });
    },
    updateClientNoteAction: async (input) => {
      const { noteId, content } = input as Record<string, string>;
      const before = notes.find(({ id }) => id === noteId);
      if (!before) return refused;
      const note = {
        ...before,
        content: content!,
        version: before.version + 1,
        edited: true,
        updatedAt: instant(NOW),
      };
      notes = notes.map((item) => (item.id === noteId ? note : item));
      return ok({ note, changed: true });
    },
    deleteClientNoteAction: async (input) => {
      const { noteId } = input as { noteId: string };
      notes = notes.filter(({ id }) => id !== noteId);
      return ok({ noteId, deleted: true });
    },
    getClientRecordAction: async () => ok(record),
    getClientPhoneSuggestionAction: async () => ok(given),
    acceptClientPhoneSuggestionAction: async () => {
      record = { ...record, phone: given!.phone, version: record.version + 1 };
      given = null;
      return ok(record);
    },
    dismissClientPhoneSuggestionAction: async () => {
      given = null;
      return ok({ dismissed: true });
    },
    updateClientAction: async (input) => {
      const next = input as Record<
        "firstName" | "lastName" | "email" | "phone",
        string | null
      >;
      record = {
        ...record,
        firstName: next.firstName ?? record.firstName,
        lastName: next.lastName || null,
        email: next.email || null,
        phone: next.phone || null,
        version: record.version + 1,
      };
      record.displayName = [record.firstName, record.lastName]
        .filter(Boolean)
        .join(" ");
      return ok({
        client: record,
        changed: true,
        retained: {
          upcomingAppointmentsWithOtherEmail: 0,
          queuedEmailsToOtherAddress: 0,
        },
      });
    },
    getClientHubAccessAction: async () => ok(access()),
    setClientHubAccessAction: async (input) => {
      hub = (input as { granted: boolean }).granted;
      return ok(access());
    },
    getClientLoyaltyAction: async () =>
      ok({
        clientId: client.id,
        programActive: true,
        balance: client.completedCount * 10,
        pointsCredited: client.completedCount * 10,
        pointsDebited: 0,
        issuedRedemptions: 0,
        rewards: [],
      }),
    getTierProgressAction: async () => {
      const visits = client.completedCount;
      return ok({
        tiers: sampleTiers,
        tierId:
          sampleTiers.findLast(({ threshold }) => threshold <= visits)?.id ??
          null,
        currentValue: visits,
        nextThreshold:
          sampleTiers.find(({ threshold }) => threshold > visits)?.threshold ??
          null,
        windowDays: 365,
        windowEnd: null,
        ruleVersion: 1,
      });
    },
    listRewardsAction: async () => ok([]),
    listClientRedemptionsAction: async () => ok([]),
    exportClientDataAction: async () => refused,
    eraseClientDataAction: async () => refused,
    fulfilRedemptionAction: async () => refused,
    cancelRedemptionAction: async () => refused,
  };
}
