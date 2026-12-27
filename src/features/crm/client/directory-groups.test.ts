import { expect, it } from "vitest";

import { directoryClient } from "../../../../tests/support/crm-fixtures";
import { groupsOf } from "./directory-groups";

const at = (local: string) => ({ at: "x", local, occurrence: null });
const named = (displayName: string) => directoryClient({ displayName });

it("cuts the names by letter, accents folded, in the order received", () => {
  const list = [named("7 Lieues"), named("Élise"), named("emma"), named("Zoé")];
  const groups = groupsOf(list, "name");
  expect(groups.map((group) => group.label)).toEqual(["#", "E", "Z"]);
  expect(groups.flatMap((group) => group.clients)).toEqual(list);
});

it("cuts by the day or the month the sort is about, and says when there is none", () => {
  const next = (local: string) =>
    directoryClient({ nextAppointment: { id: "a", startsAt: at(local) } });
  expect(
    groupsOf(
      [
        next("2026-10-28T09:00"),
        next("2026-10-28T14:00"),
        next("2026-10-29T09:00"),
        directoryClient({ nextAppointment: null }),
      ],
      "next_appointment",
    ).map(({ label, clients }) => [label, clients.length]),
  ).toEqual([
    ["mer. 28 oct.", 2],
    ["jeu. 29 oct.", 1],
    ["Rien de prévu", 1],
  ]);
  expect(
    groupsOf(
      [
        directoryClient({ lastCompletedVisitAt: at("2026-10-02T09:00") }),
        directoryClient({ lastCompletedVisitAt: null }),
      ],
      "last_visit",
    ).map((group) => group.label),
  ).toEqual(["octobre 2026", "Pas encore de visite"]);
  expect(groupsOf([named("A"), named("B")], "most_visits")).toHaveLength(1);
});
