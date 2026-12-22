import { describe, expect, it } from "vitest";

import {
  computeRuleAmountCents,
  describePaymentRuleForClient,
  paymentRuleSchema,
} from "./model";

describe("client-payments-ui model (aligned with Codex #196)", () => {
  it("validates card_hold and deposit rules matching Codex contracts", () => {
    expect(paymentRuleSchema.safeParse({ mode: "none" }).success).toBe(true);
    expect(
      paymentRuleSchema.safeParse({
        mode: "card_hold",
        label: "fee",
        delayDays: 2,
        automatic: false,
        unit: "percent",
        value: 30,
      }).success,
    ).toBe(true);
    expect(
      paymentRuleSchema.safeParse({
        mode: "deposit",
        label: "arrhes",
        unit: "cents",
        value: 5000,
      }).success,
    ).toBe(true);
    expect(
      paymentRuleSchema.safeParse({
        mode: "deposit",
        label: "arrhes",
        unit: "cents",
        value: 20, // below Stripe 50c min
      }).success,
    ).toBe(false);
  });

  it("computes amounts and generates transparent French client copy", () => {
    expect(
      computeRuleAmountCents(20000, {
        mode: "deposit",
        label: "acompte",
        unit: "percent",
        value: 30,
      }),
    ).toBe(6000);

    const holdCopy = describePaymentRuleForClient(10000, {
      mode: "card_hold",
      label: "fee",
      delayDays: 1,
      automatic: false,
      unit: "cents",
      value: 2500,
    });
    expect(holdCopy).toMatch(/0\s€ débité aujourd’hui/);
    expect(holdCopy).toContain("25");
    expect(holdCopy).toContain("1 jour");

    const arrhesCopy = describePaymentRuleForClient(
      50000,
      {
        mode: "deposit",
        label: "arrhes",
        unit: "cents",
        value: 8000,
      },
      "CHF",
    );
    expect(arrhesCopy).toContain("Arrhes");
    expect(arrhesCopy).toContain("80");
    expect(arrhesCopy).toContain("CHF");
  });
});
