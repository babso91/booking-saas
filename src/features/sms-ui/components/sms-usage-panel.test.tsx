// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { SmsUsageDto } from "../model";
import { SmsUsagePanel } from "./sms-usage-panel";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const SIGNATURE_USAGE: SmsUsageDto = {
  plan: "signature",
  enabled: true,
  periodStart: "2026-12-01",
  periodEnd: "2026-12-31",
  included: 150,
  includedUsed: 30,
  bonusRemaining: 20,
  usedThisPeriod: 30,
  remaining: 140,
  sender: "HIGANI",
};

describe("SmsUsagePanel", () => {
  it("shows inactive notice on trial/beta and disables sender editing on Core", () => {
    render(
      <SmsUsagePanel
        businessName="Maison Alma"
        initialUsage={{
          ...SIGNATURE_USAGE,
          plan: "trial",
          enabled: false,
          included: 0,
          includedUsed: 0,
          bonusRemaining: 0,
          usedThisPeriod: 0,
          remaining: 0,
        }}
      />,
    );

    expect(
      screen.getByText(/Rappels SMS inactifs sur cette offre/i),
    ).toBeTruthy();
    const input = screen.getByLabelText(
      /Expéditeur personnalisé/i,
    ) as HTMLInputElement;
    expect(input.disabled).toBe(true);
  });

  it("lets an active Signature owner update sender via PATCH /api/pro/sms/usage", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: { ...SIGNATURE_USAGE, sender: "MaisonAlma" },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <SmsUsagePanel
        businessName="Maison Alma"
        initialUsage={SIGNATURE_USAGE}
      />,
    );

    expect(screen.getByText("140 SMS")).toBeTruthy();
    expect(screen.getByText("30 / 150 (20 %)")).toBeTruthy();

    const input = screen.getByLabelText(/Expéditeur personnalisé/i);
    fireEvent.change(input, { target: { value: "MaisonAlma" } });
    fireEvent.click(screen.getByRole("button", { name: /^Enregistrer$/i }));

    expect(
      await screen.findByText(/Expéditeur enregistré : MaisonAlma/i),
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/pro/sms/usage",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ sender: "MaisonAlma" }),
      }),
    );
  });

  it("shows a pause notice and badge when smsRemindersStatus is paused (#223)", () => {
    render(
      <SmsUsagePanel
        businessName="Maison Alma"
        initialUsage={SIGNATURE_USAGE}
        smsRemindersStatus="paused"
      />,
    );

    expect(screen.getByText(/Rappels SMS en pause/i)).toBeTruthy();
    expect(screen.getByText("En pause")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: /Ouvrir Horaires/i })
        .getAttribute("href"),
    ).toBe("/app/settings/hours");
    expect(screen.getByText("140 SMS")).toBeTruthy();
  });

  it("shows unknown status instead of active when sms_reminders_enabled read fails", () => {
    render(
      <SmsUsagePanel
        businessName="Maison Alma"
        initialUsage={SIGNATURE_USAGE}
        smsRemindersStatus="unknown"
      />,
    );

    expect(screen.getByText(/État des rappels SMS inconnu/i)).toBeTruthy();
    expect(screen.getByText("État inconnu")).toBeTruthy();
    expect(screen.queryByText("En pause")).toBeNull();
  });
});
