import type { ContactDraft } from "@/features/crm/client/contact-form";
import type { listClientsAction } from "@/features/crm/actions/crm";
import type {
  BusinessInstantDto,
  ClientFilter,
  ClientSort,
  DirectoryClientDto,
} from "@/features/crm/types";
import { SAMPLE_TODAY, sampleInstant, sampleWeek } from "./sample-week";

// The invented customers of the invented week, as the directory reads them.
// The preview answers searches, filters and sorts itself: nothing is sent.

const NOW = `${SAMPLE_TODAY}T14:05`;
const instant = (local: string): BusinessInstantDto => ({
  at: sampleInstant(local.slice(0, 10), local.slice(11, 16)),
  local,
  occurrence: null,
});

/** Visits already made and the last one, spread so every row differs. */
const history: [count: number, last: string][] = [
  [14, "2026-10-06"],
  [3, "2026-09-18"],
  [22, "2026-10-13"],
  [1, "2026-08-27"],
  [8, "2026-10-02"],
  [5, "2026-07-21"],
  [11, "2026-09-29"],
];

const person = (
  id: string,
  displayName: string,
  index: number,
  visits: [number, string] | null,
  upcoming: { id: string; localStartsAt: string }[],
): DirectoryClientDto => {
  const [firstName = "", ...rest] = displayName.split(" ");
  const slug = displayName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(" ", ".");
  return {
    id,
    displayName,
    firstName,
    lastName: rest.join(" ") || null,
    email: index % 4 === 1 ? null : `${slug}@exemple.fr`,
    phone:
      index % 5 === 3
        ? null
        : `06 00 00 ${String(10 + (index % 80))} ${String(11 + index)}`,
    createdAt: instant(`2026-0${1 + (index % 9)}-12T10:00`),
    completedCount: visits?.[0] ?? 0,
    lastCompletedVisitAt: visits ? instant(`${visits[1]}T10:00`) : null,
    upcomingCount: upcoming.length,
    nextAppointment: upcoming[0]
      ? { id: upcoming[0].id, startsAt: instant(upcoming[0].localStartsAt) }
      : null,
  };
};

export const sampleClients: DirectoryClientDto[] = [
  ...sampleWeek.appointments.map((visit, index) => {
    const done = visit.status === "completed";
    const past = history[index % history.length]!;
    return person(
      visit.client.id,
      visit.client.displayName,
      index,
      done
        ? [past[0] + 1, visit.localStartsAt.slice(0, 10)]
        : index % 6 === 5
          ? null
          : past,
      visit.localStartsAt > NOW ? [visit] : [],
    );
  }),
  ...["Assia Benhamou", "Capucine Leroy", "Élodie Marchand", "Fatou Sow"].map(
    (name, index) =>
      person(`client-past-${index}`, name, index + 40, history[index]!, []),
  ),
];

/** A customer typed in the preview: no visit yet. */
export const newSampleClient = (contact: ContactDraft): DirectoryClientDto => {
  const firstName = contact.firstName.trim();
  const lastName = contact.lastName.trim() || null;
  return {
    ...person(crypto.randomUUID(), firstName, 0, null, []),
    firstName,
    lastName,
    displayName: [firstName, lastName].filter(Boolean).join(" "),
    email: contact.email.trim() || null,
    phone: contact.phone.trim() || null,
    createdAt: instant(NOW),
  };
};

const matches: Record<ClientFilter, (client: DirectoryClientDto) => boolean> = {
  all: () => true,
  upcoming: (client) => client.upcomingCount > 0,
  no_upcoming: (client) => client.upcomingCount === 0,
  visited: (client) => client.completedCount > 0,
  never_visited: (client) => client.completedCount === 0,
};

const late = "9999";
const order: Record<
  ClientSort,
  (a: DirectoryClientDto, b: DirectoryClientDto) => number
> = {
  name: (a, b) => a.displayName.localeCompare(b.displayName, "fr"),
  newest: (a, b) => b.createdAt.at.localeCompare(a.createdAt.at),
  last_visit: (a, b) =>
    (b.lastCompletedVisitAt?.at ?? "").localeCompare(
      a.lastCompletedVisitAt?.at ?? "",
    ),
  next_appointment: (a, b) =>
    (a.nextAppointment?.startsAt.at ?? late).localeCompare(
      b.nextAppointment?.startsAt.at ?? late,
    ),
  most_visits: (a, b) => b.completedCount - a.completedCount,
};

/** The directory's read, over `clients`. */
export const readSampleClients =
  (clients: DirectoryClientDto[]): typeof listClientsAction =>
  async (input) => {
    const { query, filter, sort } = input as {
      query: string;
      filter: ClientFilter;
      sort: ClientSort;
    };
    const wanted = query.trim().toLowerCase();
    const found = clients
      .filter(
        (client) =>
          matches[filter](client) &&
          [client.displayName, client.email, client.phone].some((value) =>
            value?.toLowerCase().includes(wanted),
          ),
      )
      .sort(order[sort]);
    return {
      ok: true,
      data: {
        asOf: instant(NOW).at,
        timezone: "Europe/Paris",
        totalCount: found.length,
        clients: found,
        nextCursor: null,
      },
    };
  };
