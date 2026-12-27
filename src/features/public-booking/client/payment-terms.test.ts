import { expect, it } from "vitest";

import { goesBack, inTimeWords, minutesLeft } from "./payment-terms";

const revision = "50000000-0000-4000-8000-000000000001";
const deposit = {
  mode: "deposit",
  unit: "percent",
  value: 30,
  revision,
} as const;

it("what comes back, cent for cent as the server rounds it", () => {
  // Nothing agreed: a deposit is kept.
  expect(goesBack({ ...deposit, label: "acompte" }, 2850)).toEqual({
    inTime: 0,
    late: 0,
  });
  expect(
    goesBack({ ...deposit, label: "arrhes", keepOnTime: 50 }, 2851),
  ).toEqual({ inTime: 1425, late: 0 });
  // The whole price always comes back in time.
  expect(
    goesBack({ ...deposit, label: "total", value: 100, keepLate: 30 }, 9500),
  ).toEqual({ inTime: 9500, late: 6650 });
});

it("the delay, in words", () => {
  expect(inTimeWords(0)).toBe("avant le début");
  expect(inTimeWords(90)).toBe("au moins 1 h 30 avant");
  expect(inTimeWords(2880)).toBe("au moins 48 h avant");
  expect(inTimeWords(7 * 1440)).toBe("au moins 7 jours avant");
});

it("ten minutes read 10, even when the server's clock is a little ahead", () => {
  expect(minutesLeft(600_040, 0)).toBe(10);
  expect(minutesLeft(540_000, 0)).toBe(9);
  expect(minutesLeft(0, 5_000)).toBe(1);
});
