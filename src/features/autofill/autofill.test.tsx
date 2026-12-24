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
const scheduleMock = vi.fn();

vi.mock("@/features/booking-policy/actions", () => ({
  setWaitlistEnabledAction: (input: unknown) => toggleWaitlistMock(input),
}));

vi.mock("@/features/growth-server/actions", () => ({
  estimateCampaignAction: (input: unknown) => estimateMock(input),
  scheduleCampaignAction: (input: unknown) => scheduleMock(input),
}));

import { ClientTermProvider } from "@/features/experience/studio/wording";
import { CLIENTE } from "@/features/wording/model";

import { AutofillStudio } from "./components/autofill-studio";
import {
  RETENTION_PRESETS,
  estimateAutofillMonthlyRoi,
  extractHashToken,
} from "./presets";
import { autofillErrorMessage, createIdempotencyKey } from "./request-id";

describe("autofill & retention studio", () => {
  it("computes monthly ROI, extracts hash token, and generates unique v4 requestIds", () => {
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
    expect(RETENTION_PRESETS.length).toBeGreaterThanOrEqual(5);

    const k1 = createIdempotencyKey();
    const k2 = createIdempotencyKey();
    expect(k1).not.toBe(k2);
    expect(k1).not.toBe("00000000-0000-4000-8000-000000000000");
    expect(autofillErrorMessage("quota_exceeded")).toContain("budget mensuel");
  });

  it("uses useClientWords, native Switch/Button/Notice, maps errors and reuses stable requestId per estimate", async () => {
    scheduleMock
      .mockResolvedValueOnce({
        ok: false,
        error: { code: "rate_limited", message: "RAW SERVER ERROR" },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: { id: "44444444-4444-4444-8444-444444444444" },
      });

    render(
      <ClientTermProvider term={CLIENTE}>
        <AutofillStudio
          businessName="Atelier Camille"
          initialWaitlistEnabled={false}
        />
      </ClientTermProvider>,
    );

    expect(
      screen.getByText(/Comble les annulations & fais revenir tes clientes/),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("switch", { name: /Activer la liste d’attente/i }),
    );
    expect(await screen.findByText(/Liste d’attente activée/)).toBeTruthy();
    expect(toggleWaitlistMock).toHaveBeenCalledWith({ enabled: true });

    fireEvent.click(
      screen.getByRole("button", {
        name: /Voir combien de clientes sont éligibles/i,
      }),
    );
    expect(await screen.findByText(/14 clientes éligibles/)).toBeTruthy();

    // First schedule click fails -> raw server error is NOT displayed, friendly French error IS.
    fireEvent.click(
      screen.getByRole("button", { name: /Planifier la relance/i }),
    );
    expect(
      await screen.findByText(/Trop de tentatives en peu de temps/),
    ).toBeTruthy();
    expect(screen.queryByText(/RAW SERVER ERROR/)).toBeNull();

    // Retry on the SAME estimate MUST send the EXACT SAME requestId!
    fireEvent.click(
      screen.getByRole("button", { name: /Planifier la relance/i }),
    );
    expect(await screen.findByText(/Relance douce planifiée/)).toBeTruthy();
    expect(scheduleMock).toHaveBeenCalledTimes(2);
    const firstArg = scheduleMock.mock.calls[0]?.[0] as { requestId: string };
    const secondArg = scheduleMock.mock.calls[1]?.[0] as { requestId: string };
    expect(firstArg.requestId).toBe(secondArg.requestId);
  });
});
