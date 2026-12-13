import { describe, expect, it } from "vitest";

import {
  buildProcessingTimeline,
  packageIssueInputSchema,
  packageSummarySchema,
} from "./model";

describe("packages-ui model (aligned with Codex #197)", () => {
  it("validates package issuance and remaining <= sessions invariant", () => {
    expect(
      packageIssueInputSchema.safeParse({
        requestId: "11111111-1111-4111-8111-111111111111",
        clientId: "22222222-2222-4222-8222-222222222222",
        serviceId: "33333333-3333-4333-8333-333333333333",
        sessions: 10,
        title: "Carnet 10 séances coaching",
      }).success,
    ).toBe(true);

    expect(
      packageSummarySchema.safeParse({
        id: "11111111-1111-4111-8111-111111111111",
        serviceId: "33333333-3333-4333-8333-333333333333",
        sessions: 10,
        title: "Carnet 10",
        remaining: 12,
      }).success,
    ).toBe(false);
  });

  it("splits processing timeline cleanly and rejects sums exceeding service duration", () => {
    const timeline = buildProcessingTimeline(150, {
      applicationMin: 45,
      processingMin: 45,
      finishMin: 60,
    });
    expect(timeline).not.toBeNull();
    expect(timeline?.[0]?.minutes).toBe(45);
    expect(timeline?.[1]).toMatchObject({
      kind: "free_processing",
      minutes: 45,
    });
    expect(timeline?.[2]?.minutes).toBe(60);

    expect(
      buildProcessingTimeline(150, {
        applicationMin: 45,
        processingMin: 45,
        finishMin: 30,
      }),
    ).toBeNull();
  });
});
