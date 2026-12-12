import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import {
  processingSchedule,
  processingInput,
} from "@/features/availability/processing";
import { bookingInput, issueInput, packageSummary } from "./index";

const split = { applicationMin: 15, processingMin: 60, finishMin: 15 };
it("keeps the finish, extra minutes and buffer occupied", () => {
  expect(processingSchedule(split, 95, 10)).toEqual([
    { from: 0, to: 15 },
    { from: 75, to: 105 },
  ]);
  expect(processingSchedule({ enabled: false }, 60, 0)).toEqual([
    { from: 0, to: 60 },
  ]);
  expect(() => processingSchedule(split, 89, 0)).toThrow();
  expect(
    processingInput.safeParse({ ...split, processingMin: 0 }).success,
  ).toBe(false);
});
it("issues only whole sessions and never accepts a caller's balance", () => {
  const issue = {
    serviceId: randomUUID(),
    clientId: randomUUID(),
    requestId: randomUUID(),
    title: "Coupe",
    sessions: 5,
  };
  expect(issueInput.parse(issue)).toEqual(issue);
  for (const sessions of [-1, 0, 1.1, 1001])
    expect(issueInput.safeParse({ ...issue, sessions }).success).toBe(false);
  expect(issueInput.safeParse({ ...issue, remaining: 100 }).success).toBe(
    false,
  );
  expect(
    packageSummary.safeParse({ ...issue, id: randomUUID(), remaining: 6 })
      .success,
  ).toBe(false);
});
it("requires a time zone and binds the customer to the package", () => {
  const input = {
    requestId: randomUUID(),
    packageId: randomUUID(),
    startsAt: "2027-01-02T10:00:00",
  };
  expect(bookingInput.safeParse(input).success).toBe(false);
  expect(
    bookingInput.safeParse({
      ...input,
      startsAt: input.startsAt + "Z",
      clientId: randomUUID(),
    }).success,
  ).toBe(false);
});
