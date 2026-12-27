// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import {
  sampleInstant,
  sampleWeek,
  SAMPLE_TODAY,
} from "../fixtures/sample-week";
import { ClassiqueToday } from "./classique-today";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const show = (time: string, agenda = sampleWeek) => {
  const now = Date.parse(sampleInstant(SAMPLE_TODAY, time));
  return render(
    <ClassiqueToday
      firstName="Maëlys"
      agenda={agenda}
      date={SAMPLE_TODAY}
      serverNow={now}
      frozenNow={now}
    />,
  );
};
const moment = () => within(screen.getByRole("region", { name: "Maintenant" }));

it("puts who is there now in front, one tap from the visit", () => {
  show("14:05");
  expect(moment().getByText("Créneau en cours")).toBeTruthy();
  const link = moment().getByRole("link", { name: "Sarah Benali" });
  expect(link.getAttribute("href")).toMatch(
    new RegExp(`^/app\\?date=${SAMPLE_TODAY}&rdv=`),
  );
  expect(moment().getByRole("progressbar").getAttribute("aria-valuetext")).toBe(
    "fin prévue dans 40 min",
  );
});

it("between visits, says who comes next and when", () => {
  show("14:50");
  expect(moment().getByText("Prochain rendez-vous dans 10 min")).toBeTruthy();
  expect(moment().getByText("Léa Fontaine")).toBeTruthy();
});

it("a note is only said to exist, never shown", () => {
  const { container } = show("14:50");
  const notes = sampleWeek.appointments.flatMap(({ internalNotes }) =>
    internalNotes?.trim() ? [internalNotes] : [],
  );
  expect(notes.length).toBeGreaterThan(0);
  expect(screen.getAllByText("Note").length).toBeGreaterThan(0);
  for (const note of notes) expect(container.textContent).not.toContain(note);
});

it("a day over, and a day with nobody", () => {
  const over = show("21:00");
  expect(moment().getByText("Journée terminée")).toBeTruthy();
  over.unmount();
  show("10:00", { ...sampleWeek, appointments: [], blocks: [] });
  expect(moment().getByText("Rien de prévu")).toBeTruthy();
  expect(screen.queryByText("Le programme")).toBeNull();
});
