// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const toggleWaitlistMock = vi.fn().mockResolvedValue({ ok: true, data: {} });
const estimateMock = vi.fn().mockResolvedValue({
  ok: true,
  data: {
    estimateId: "33333333-3333-4333-8333-333333333333",
    eligibleCount: 14,
    estimatedUnits: 14,
    simulated: true,
  },
});
const scheduleMock = vi.fn().mockResolvedValue({
  ok: true,
  data: { id: "44444444-4444-4444-8444-444444444444" },
});

vi.mock("@/features/booking-policy/actions", () => ({
  setWaitlistEnabledAction: (input: unknown) => toggleWaitlistMock(input),
}));

vi.mock("@/features/growth-server/actions", () => ({
  estimateCampaignAction: (input: unknown) => estimateMock(input),
  scheduleCampaignAction: (input: unknown) => scheduleMock(input),
}));

import { AutofillStudio } from "./components/autofill-studio";
import {
  RETENTION_PRESETS,
  estimateAutofillMonthlyRoi,
  extractHashToken,
} from "./presets";

describe("autofill & retention studio", () => {
  it("computes monthly ROI and extracts secret waitlist tokens strictly from URL hash", () => {
    const roi = estimateAutofillMonthlyRoi({
      recoveredSlotsPerMonth: 3,
      averageTicketEuros: 60,
      planPriceEuros: 29,
    });
    expect(roi.monthlyRevenueEuros).toBe(180);
    expect(roi.netGainEuros).toBe(151);
    expect(roi.paybackMultiplier).toBe(6.2);

    expect(extractHashToken("#t=0123456789abcdef0123456789abcdef")).toBe(
      "0123456789abcdef0123456789abcdef",
    );
    expect(extractHashToken("#t=short")).toBeNull();
    expect(extractHashToken("")).toBeNull();
    expect(RETENTION_PRESETS.length).toBeGreaterThanOrEqual(5);
  });

  it("toggles real waitlist setting and estimates/schedules retention campaign", async () => {
    render(
      <AutofillStudio
        businessName="Atelier Camille"
        initialWaitlistEnabled={false}
      />,
    );

    fireEvent.click(
      screen.getByRole("switch", { name: /Activer la liste d’attente/i }),
    );
    expect(await screen.findByText(/Liste d’attente activée/)).toBeTruthy();
    expect(toggleWaitlistMock).toHaveBeenCalledWith({ enabled: true });

    fireEvent.click(
      screen.getByRole("button", {
        name: /Voir combien de clients sont éligibles/i,
      }),
    );
    expect(
      await screen.findByText(/14 client\(s\) éligible\(s\)/),
    ).toBeTruthy();
    expect(estimateMock).toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole("button", { name: /Planifier la relance/i }),
    );
    expect(await screen.findByText(/Relance douce planifiée/)).toBeTruthy();
    expect(scheduleMock).toHaveBeenCalled();
  });
});
