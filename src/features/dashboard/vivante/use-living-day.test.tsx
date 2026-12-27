// @vitest-environment jsdom
import { render, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { expect, it, vi } from "vitest";

import { todayModel } from "../client/today-model";
import {
  sampleInstant,
  sampleWeek,
  SAMPLE_TODAY,
} from "../fixtures/sample-week";
import { dayTones } from "./tones";
import { useLivingDay } from "./use-living-day";

const use = vi.hoisted(() => vi.fn());
vi.mock("@/features/experience/living/engine", () => ({
  createEngine: () => ({
    use,
    moment: vi.fn(),
    rest: vi.fn(),
    destroy: vi.fn(),
  }),
}));
vi.mock("./journee", () => ({ default: {} }));

const now = Date.parse(sampleInstant(SAMPLE_TODAY, "14:05"));
const model = todayModel(sampleWeek, SAMPLE_TODAY, now);
const tones = dayTones("couleur", null);

function Day() {
  const root = useRef<HTMLDivElement>(null);
  useLivingDay(root, { model, now, at: null, tones });
  return <div ref={root} />;
}

it("her day pours in once, then is already there when she comes back", async () => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const first = render(<Day />);
  await waitFor(() => expect(use).toHaveBeenCalledTimes(1));
  first.unmount();
  render(<Day />);
  await waitFor(() => expect(use).toHaveBeenCalledTimes(2));
  expect(use.mock.calls.map(([, look]) => look.settled)).toEqual([false, true]);
});
