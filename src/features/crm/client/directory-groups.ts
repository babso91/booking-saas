import type { ClientSort, DirectoryClientDto } from "@/features/crm/types";

import { monthAndYear, weekdayDate } from "./format";

export type DirectoryGroup = {
  /** What its customers share, in the words of the sort; null: no heading. */
  label: string | null;
  clients: DirectoryClientDto[];
};

const labelOf: Record<
  ClientSort,
  (client: DirectoryClientDto) => string | null
> = {
  // The server sorts on the first name: accents fold, anything else is "#".
  name: ({ displayName }) => {
    const letter = displayName
      .trim()
      .charAt(0)
      .normalize("NFD")
      .charAt(0)
      .toUpperCase();
    return /[A-Z]/.test(letter) ? letter : "#";
  },
  next_appointment: ({ nextAppointment }) =>
    nextAppointment ? weekdayDate(nextAppointment.startsAt) : "Rien de prévu",
  last_visit: ({ lastCompletedVisitAt }) =>
    lastCompletedVisitAt
      ? monthAndYear(lastCompletedVisitAt)
      : "Pas encore de visite",
  newest: ({ createdAt }) => monthAndYear(createdAt),
  most_visits: () => null,
};

/**
 * The list cut where its own order changes subject: a letter, a day, a month.
 * Only neighbours are gathered, so the server's order is never touched.
 */
export function groupsOf(
  clients: DirectoryClientDto[],
  sort: ClientSort,
): DirectoryGroup[] {
  const groups: DirectoryGroup[] = [];
  for (const client of clients) {
    const label = labelOf[sort](client);
    const last = groups.at(-1);
    if (last && last.label === label) last.clients.push(client);
    else groups.push({ label, clients: [client] });
  }
  return groups;
}
