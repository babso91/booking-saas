import { describe, expect, it } from "vitest";

import { reminderMessage } from "@/features/sms/worker";

import {
  buildSmsReminderPreview,
  canCustomizeSender,
  smsSenderSchema,
  suggestSmsSender,
  usagePercent,
} from "./model";

describe("sms-ui model helpers", () => {
  it("validates GSM-7 alphanumeric sender rules matching Codex contract", () => {
    expect(smsSenderSchema.safeParse("HIGANI").success).toBe(true);
    expect(smsSenderSchema.safeParse("MaisonAlma1").success).toBe(true);
    expect(smsSenderSchema.safeParse("123456").success).toBe(false);
    expect(smsSenderSchema.safeParse("Maison Alma").success).toBe(false);
    expect(smsSenderSchema.safeParse("TropLongSender").success).toBe(false);
    expect(smsSenderSchema.safeParse("Écrin").success).toBe(false);
  });

  it("suggests clean ASCII sender names and matches reminderMessage from worker.ts", () => {
    expect(suggestSmsSender("Maison Écrin Paris")).toBe("MaisonEcrin");
    expect(suggestSmsSender("123 456")).toBe("HIGANI");

    const sampleDate = "15/12/2026 a 14:00";
    const preview = buildSmsReminderPreview({
      businessName: "Maison Écrin",
      sampleDate,
    });
    const workerMsg = reminderMessage({
      appointmentId: "appt-1",
      businessId: "biz-1",
      businessName: "Maison Écrin",
      sender: "HIGANI",
      recipient: "+33600000000",
      localStartsAt: sampleDate,
    });
    expect(preview).toBe(workerMsg.content);
    expect(preview.length).toBeLessThanOrEqual(160);
  });

  it("allows sender customization only on active Signature plan and caps usage percent", () => {
    expect(usagePercent(25, 50)).toBe(50);
    expect(usagePercent(0, 0)).toBe(0);
    expect(usagePercent(90, 50)).toBe(100);

    const base = {
      periodStart: "2026-12-01",
      periodEnd: "2026-12-31",
      included: 150,
      includedUsed: 10,
      bonusRemaining: 0,
      usedThisPeriod: 10,
      remaining: 140,
      sender: "HIGANI",
    };

    expect(
      canCustomizeSender({ ...base, plan: "signature", enabled: true }),
    ).toBe(true);
    expect(
      canCustomizeSender({ ...base, plan: "signature", enabled: false }),
    ).toBe(false);
    expect(canCustomizeSender({ ...base, plan: "core", enabled: true })).toBe(
      false,
    );
  });
});
