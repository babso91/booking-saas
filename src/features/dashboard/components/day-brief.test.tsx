// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { todayModel } from "../client/today-model";
import {
  sampleWeek,
  SAMPLE_TODAY,
  sampleInstant,
} from "../fixtures/sample-week";
import { DayBrief, greetingOf } from "./day-brief";

const at = (time: string) =>
  todayModel(
    sampleWeek,
    SAMPLE_TODAY,
    Date.parse(sampleInstant(SAMPLE_TODAY, time)),
  );

it("uses local time and counts only future starts as upcoming", () => {
  const model = at("14:05");
  render(<DayBrief model={model} firstName="Maëlys" />);
  expect(screen.getByText(`${greetingOf(model)} Maëlys.`)).toBeTruthy();
  const upcoming = model.visits.filter((v) => v.state === "upcoming").length;
  expect(
    screen.getByText(new RegExp("dont " + upcoming + " à venir")),
  ).toBeTruthy();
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
  expect(screen.getByText(`${greetingOf(model)}.`)).toBeTruthy();
  expect(screen.getByText(/Établissement fermé/)).toBeTruthy();
  expect(screen.queryByText(/%/)).toBeNull();
});
it("does not describe yesterday during the midnight refresh", () => {
  const { container } = render(
    <DayBrief model={{ ...at("10:00"), nowTime: null }} />,
  );
  expect(container.childElementCount).toBe(0);
});
it("greets differently from one day to the next, the same all along a part of the day", () => {
  const said = (day: number, nowTime: string) =>
    greetingOf({
      ...at("10:00"),
      date: new Date(Date.UTC(2026, 11, day)).toISOString().slice(0, 10),
      nowTime,
    });
  for (const time of ["02:00", "08:00", "15:00", "20:00"])
    for (let day = 1; day < 60; day += 1)
      expect(said(day, time)).not.toBe(said(day + 1, time));
  expect(said(27, "05:00")).toBe(said(27, "11:59"));
  const mornings = Array.from({ length: 60 }, (_, day) => said(day, "08:00"));
  expect(new Set(mornings.filter((g) => g !== "Bonjour")).size).toBeGreaterThan(
    7,
  );
  expect(mornings).toContain("Bon dimanche");
  // Never the morning's words in the evening.
  for (let day = 1; day < 60; day += 1)
    expect(said(day, "20:00")).not.toMatch(/jour|matin|midi/);
});
