// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PackagesProcessingStudio } from "./packages-processing-studio";

const issueSpy = vi.fn().mockResolvedValue({
  ok: true,
  data: {
    id: "99999999-9999-4999-8999-999999999999",
    serviceId: "33333333-3333-4333-8333-333333333333",
    sessions: 10,
    title: "Carnet 10 séances coaching",
    remaining: 10,
  },
});

const processingSpy = vi.fn().mockResolvedValue({
  ok: true,
  data: { enabled: true, applicationMin: 45, processingMin: 40, finishMin: 30 },
});

vi.mock("../actions", () => ({
  issuePackageUiAction: (...args: unknown[]) => issueSpy(...args),
  saveServiceProcessingUiAction: (...args: unknown[]) => processingSpy(...args),
}));

afterEach(() => {
  cleanup();
  issueSpy.mockClear();
  processingSpy.mockClear();
});

describe("PackagesProcessingStudio", () => {
  it("issues a 10-session package and saves hair processing phases", async () => {
    render(
      <PackagesProcessingStudio
        clients={[
          {
            id: "22222222-2222-4222-8222-222222222222",
            displayName: "Thomas L.",
          },
        ]}
        services={[
          {
            id: "33333333-3333-4333-8333-333333333333",
            name: "Balayage complet",
            durationMinutes: 150,
          },
        ]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Créer le carnet/i }));
    expect(await screen.findByText(/10 \/ 10 restantes/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: /Temps de pose/i }));
    expect(screen.getByText(/Pose libre \(45 min\)/i)).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: /Enregistrer la découpe/i }),
    );
    expect(
      await screen.findByText(/Temps de pose activé sur « Balayage complet »/i),
    ).toBeTruthy();
  });
});
