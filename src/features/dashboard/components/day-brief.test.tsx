// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { todayModel } from "../client/today-model";
import {
  sampleWeek,
  SAMPLE_TODAY,
  sampleInstant,
} from "../fixtures/sample-week";
import { DayBrief } from "./day-brief";

const at = (time: string) =>
  todayModel(
    sampleWeek,
    SAMPLE_TODAY,
    Date.parse(sampleInstant(SAMPLE_TODAY, time)),
  );

it("uses local time and counts only future starts as upcoming", () => {
  const model = at("14:05");
  render(<DayBrief model={model} firstName="Maëlys" showNext />);
  expect(screen.getByText("Bonjour Maëlys.")).toBeTruthy();
  const upcoming = model.visits.filter((v) => v.state === "upcoming").length;
  expect(
    screen.getByText(new RegExp("dont " + upcoming + " à venir")),
  ).toBeTruthy();
  expect(screen.getByText(/Prochain rendez-vous à/).textContent).toContain(
    model.next!.appointment.client.displayName,
  );
});
it("handles evening, an empty closed day and missing name", () => {
  const model = at("18:00");
  render(
    <DayBrief
      model={{
        ...model,
        counts: { total: 0, done: 0, left: 0, online: 0 },
        closure: { kind: "weekly" },
        week: [],
        next: null,
      }}
    />,
  );
  expect(screen.getByText("Bonsoir.")).toBeTruthy();
  expect(screen.getByText(/Établissement fermé/)).toBeTruthy();
  expect(screen.queryByText(/%/)).toBeNull();
});
it("does not describe yesterday during the midnight refresh", () => {
  const { container } = render(
    <DayBrief model={{ ...at("10:00"), nowTime: null }} />,
  );
  expect(container.childElementCount).toBe(0);
});
