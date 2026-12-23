// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ClientTermProvider } from "@/features/experience/studio/wording";

import { OnboardingKitView } from "./onboarding-kit-view";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("OnboardingKitView", () => {
  it("renders progress checklist in tutoiement and copies booking link on click", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(
      <ClientTermProvider term="cliente">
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
        />
      </ClientTermProvider>,
    );

    expect(screen.getByText(/Lance ta page en 10 minutes/i)).toBeTruthy();
    expect(screen.queryByText(/Lancez votre page/i)).toBeNull();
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

  it("shows an explicit error notice when clipboard copy fails", async () => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: vi.fn().mockRejectedValue(new Error("permission denied")),
      },
      configurable: true,
    });

    render(
      <OnboardingKitView
        businessName="Cabinet Sophie"
        bookingUrl="https://higani.com/b/cabinet-sophie"
        snapshot={{
          activeServicesCount: 1,
          weeklyHoursCount: 1,
          clientsCount: 1,
          sitePublished: true,
          calendarConnected: true,
        }}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Copier mon lien de réservation/i }),
    );
    expect(await screen.findByText(/Copie impossible/i)).toBeTruthy();
  });

  it("surfaces unknown step statuses clearly instead of marking failed reads as undone", () => {
    render(
      <OnboardingKitView
        businessName="Cabinet Sophie"
        bookingUrl="https://higani.com/b/cabinet-sophie"
        snapshot={{
          activeServicesCount: 2,
          weeklyHoursCount: 5,
          clientsCount: 1,
          sitePublished: null,
          calendarConnected: null,
        }}
      />,
    );

    expect(
      screen.getByText(/Certains états n’ont pas pu être vérifiés/i),
    ).toBeTruthy();
    expect(screen.getAllByText("État indisponible")).toHaveLength(2);
  });

  it("isolates the counter card for printing and hides surrounding sections", () => {
    const { container } = render(
      <OnboardingKitView
        businessName="Cabinet Sophie"
        bookingUrl="https://higani.com/b/cabinet-sophie"
        snapshot={{
          activeServicesCount: 1,
          weeklyHoursCount: 1,
          clientsCount: 1,
          sitePublished: true,
          calendarConnected: true,
        }}
      />,
    );

    const card = container.querySelector('[data-print-card="true"]');
    expect(card).toBeTruthy();
    expect(card?.textContent).toContain("Cabinet Sophie");
    expect(card?.textContent).toContain("https://higani.com/b/cabinet-sophie");
    expect(container.querySelector("header")?.className).toContain(
      "print:hidden",
    );
  });
});
