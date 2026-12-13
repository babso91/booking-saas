// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { OnboardingKitView } from "./onboarding-kit-view";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("OnboardingKitView", () => {
  it("renders progress checklist and copies booking link on click", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(
      <OnboardingKitView
        businessName="Cabinet Sophie"
        bookingUrl="https://higani.com/b/cabinet-sophie"
        snapshot={{
          activeServicesCount: 2,
          weeklyHoursCount: 5,
          clientsCount: 0,
          sitePublished: false,
          calendarConnected: false,
        }}
      />,
    );

    expect(
      screen.getByText(/Progression : 2 \/ 5 étapes \(40 %\)/i),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: /Copier mon lien de réservation/i }),
    );
    expect(await screen.findByText(/Lien copié !/i)).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(
      "https://higani.com/b/cabinet-sophie",
    );
  });
});
