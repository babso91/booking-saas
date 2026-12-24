// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SeriesPreview } from "@/features/appointment-series/data";
import { sampleWeek } from "@/features/dashboard/fixtures/sample-week";

import {
  VisitActionsContext,
  type VisitActions,
} from "../client/visit-actions";
import { RepeatAppointment } from "./repeat-appointment";

const visit = sampleWeek.appointments.find(
  (item) => item.status === "confirmed",
)!;
type Occurrence = SeriesPreview["occurrences"][number];
const date = (
  key: string,
  day: string,
  state: Occurrence["state"] = "available",
  utcCandidates = [`${day}T09:00:00Z`],
): Occurrence => ({
  key,
  requestedLocalStart: `${day}T10:00:00`,
  utcCandidates,
  state,
});
const preview = (
  occurrences: Occurrence[],
  previewVersion = "p1",
): SeriesPreview => ({
  previewVersion,
  timeZone: "Europe/Paris",
  quote: {
    serviceName: visit.service.name,
    durationMinutes: 60,
    priceCents: visit.priceCents,
  },
  occurrences,
});
const ok = <T,>(data: T) => ({ ok: true as const, data });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
const settle = () => act(() => vi.advanceTimersByTimeAsync(400));

async function open(
  read: (input: unknown) => Promise<unknown>,
  commit: (input: unknown) => Promise<unknown> = async () =>
    ok({ seriesId: "s", appointmentIds: [] }),
) {
  const previewSeriesAction = vi.fn(read);
  const commitSeriesAction = vi.fn(commit);
  const repeated = vi.fn();
  render(
    <VisitActionsContext
      value={
        {
          previewSeriesAction,
          commitSeriesAction,
        } as unknown as VisitActions
      }
    >
      <RepeatAppointment
        appointment={visit}
        zone={null}
        onRepeated={repeated}
      />
    </VisitActionsContext>,
  );
  fireEvent.click(screen.getByRole("button", { name: /Répéter ce/ }));
  await settle();
  return { previewSeriesAction, commitSeriesAction, repeated };
}
const add = async (name: RegExp) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await settle();
};

describe("Répéter un rendez-vous", () => {
  it("repeats the same visit at the same hour, four weeks apart by default", async () => {
    const { previewSeriesAction } = await open(async () => ok(preview([])));
    expect(previewSeriesAction).toHaveBeenCalledWith(
      expect.objectContaining({
        clientId: visit.client.id,
        serviceId: visit.service.id,
        repeatEveryWeeks: 4,
        end: { count: 3 },
      }),
    );
    const { firstLocalStart } = previewSeriesAction.mock.calls[0]![0] as {
      firstLocalStart: string;
    };
    expect(firstLocalStart.slice(11)).toBe(visit.localStartsAt.slice(11, 16));
    // Never a date already gone, always on the visit's own rhythm.
    const weeks =
      (Date.parse(firstLocalStart.slice(0, 10)) -
        Date.parse(visit.localStartsAt.slice(0, 10))) /
      (28 * 86_400_000);
    expect(weeks).toBeGreaterThanOrEqual(1);
    expect(Number.isInteger(weeks)).toBe(true);
  });

  it("adds only the free dates, and says until when", async () => {
    const { commitSeriesAction, repeated } = await open(async () =>
      ok(
        preview([
          date("o1", "2027-02-01"),
          date("o2", "2027-03-01", "conflict"),
          date("o3", "2027-03-29"),
        ]),
      ),
    );
    expect(screen.getByText("Déjà pris")).toBeTruthy();
    expect(
      screen
        .getAllByRole("checkbox")
        .map((box) => box.hasAttribute("disabled")),
    ).toEqual([false, true, false]);
    await add(/Ajouter 2 rendez-vous/);
    expect(commitSeriesAction).toHaveBeenCalledWith({
      requestId: expect.any(String),
      previewVersion: "p1",
      selected: [
        { key: "o1", startsAt: "2027-02-01T09:00:00Z" },
        { key: "o3", startsAt: "2027-03-29T09:00:00Z" },
      ],
    });
    expect(repeated).toHaveBeenCalledOnce();
    expect(screen.getByText(/2 rendez-vous ajoutés/).textContent).toContain(
      "29 mars 2027",
    );
  });

  it("asks which hour when the clocks change, and never picks for her", async () => {
    const { commitSeriesAction } = await open(async () =>
      ok(
        preview([
          date("o1", "2027-10-31", "ambiguous", ["2027-A", "2027-B"]),
          date("o2", "2027-03-28", "nonexistent", ["2027-C"]),
        ]),
      ),
    );
    expect(
      screen.getByRole("button", { name: "Aucune date choisie" }),
    ).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("radio", { name: /heure d’hiver/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /28 mars/ }));
    await add(/Ajouter 2 rendez-vous/);
    expect(commitSeriesAction).toHaveBeenCalledWith(
      expect.objectContaining({
        selected: [
          { key: "o1", startsAt: "2027-B" },
          { key: "o2", startsAt: "2027-C" },
        ],
      }),
    );
  });

  it("reads the dates again when one was taken meanwhile", async () => {
    let version = 0;
    const { previewSeriesAction, repeated } = await open(
      async () => ok(preview([date("o1", "2027-02-01")], `p${++version}`)),
      async () => ({ ok: false, error: { code: "calendar_conflict" } }),
    );
    await add(/Ajouter ce rendez-vous/);
    await settle();
    expect(screen.getByText("Dates prises")).toBeTruthy();
    expect(previewSeriesAction).toHaveBeenCalledTimes(2);
    expect(repeated).not.toHaveBeenCalled();
  });

  it("sends a lost answer again with the same key", async () => {
    let lost = true;
    const { commitSeriesAction } = await open(
      async () => ok(preview([date("o1", "2027-02-01")])),
      async () => {
        if (!lost) return ok({ seriesId: "s", appointmentIds: [] });
        lost = false;
        throw new TypeError("Failed to fetch");
      },
    );
    await add(/Ajouter ce rendez-vous/);
    await add(/Ajouter ce rendez-vous/);
    const [first, second] = commitSeriesAction.mock.calls;
    expect(second).toEqual(first);
  });

  it("asks once for a burst of taps, and never shows old dates as chosen", async () => {
    const { previewSeriesAction } = await open(async () =>
      ok(preview([date("o1", "2027-02-01")])),
    );
    const more = screen.getByRole("button", { name: "Plus de rendez-vous" });
    fireEvent.click(more);
    fireEvent.click(more);
    fireEvent.click(more);
    expect(
      screen.getByRole("button", { name: "Lecture des dates…" }),
    ).toHaveProperty("disabled", true);
    await settle();
    expect(previewSeriesAction).toHaveBeenCalledTimes(2);
    expect(previewSeriesAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ end: { count: 6 } }),
    );
  });
});
