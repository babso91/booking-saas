// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ClientTermProvider } from "@/features/experience/studio/wording";
import { CLIENTE } from "@/features/wording/model";

import { TravelSettingsEditor } from "./travel-settings-editor";

const saveSpy = vi.fn();
const setServiceMobileSpy = vi.fn();
const setAllServicesMobileSpy = vi.fn();

vi.mock("../actions/travel", () => ({
  saveTravelSettingsAction: (...args: unknown[]) => saveSpy(...args),
}));

vi.mock("@/features/services/actions/services", () => ({
  setServiceMobileAction: (...args: unknown[]) => setServiceMobileSpy(...args),
  setAllServicesMobileAction: (...args: unknown[]) =>
    setAllServicesMobileSpy(...args),
}));

afterEach(() => {
  cleanup();
  saveSpy.mockReset();
  setServiceMobileSpy.mockReset();
  setAllServicesMobileSpy.mockReset();
});

const SAMPLE_SERVICES = [
  {
    id: "30000000-0000-4000-8000-000000000001",
    name: "Pose gel complète",
    active: true,
    isMobile: false,
  },
  {
    id: "30000000-0000-4000-8000-000000000002",
    name: "Manucure russe",
    active: true,
    isMobile: false,
  },
];

describe("TravelSettingsEditor", () => {
  it("asks where she receives her clientes (using ClientTermProvider), configures travel buffer, and lets her manage postal code chips + 1-tap days", async () => {
    saveSpy.mockResolvedValueOnce({
      ok: true,
      data: {
        enabled: true,
        travelBufferMinutes: 20,
        arrivalWindowMinutes: 30,
        travelFeeCents: 1500,
        requireAccessNotes: false,
        enRouteEtaMinutes: 15,
        zones: [
          {
            id: "z-1",
            weekday: 3,
            label: "Mercredi · 35000",
            postalCodes: ["35000", "35700"],
          },
        ],
      },
    });
    setAllServicesMobileSpy.mockResolvedValueOnce({
      ok: true,
      data: { updatedCount: 2 },
    });

    render(
      <ClientTermProvider term={CLIENTE}>
        <TravelSettingsEditor
          initialSettings={{
            enabled: false,
            travelBufferMinutes: 20,
            arrivalWindowMinutes: 30,
            travelFeeCents: 1500,
            requireAccessNotes: false,
            enRouteEtaMinutes: 15,
            zones: [],
          }}
          initialServices={SAMPLE_SERVICES}
        />
      </ClientTermProvider>,
    );

    expect(
      screen.getByRole("heading", { name: /Où reçois-tu tes clientes/i }),
    ).toBeTruthy();

    // Select "À domicile"
    fireEvent.click(screen.getByRole("radio", { name: /^À domicile/i }));

    // Travel buffer field is now wired in #219 and configurable
    const bufferSelect = screen.getByLabelText(
      /Temps de trajet après un rendez-vous/i,
    );
    fireEvent.change(bufferSelect, { target: { value: "30" } });

    // Add a day tour, pick Mercredi in 1 tap, add postal codes as chips, leave sector name empty
    fireEvent.click(screen.getByRole("button", { name: /Ajouter un jour/i }));
    fireEvent.click(screen.getByRole("button", { name: "Mer" }));

    const cpInput = screen.getByPlaceholderText(/Ex\. 75011 ou 75/i);
    fireEvent.change(cpInput, { target: { value: "35000" } });
    fireEvent.keyDown(cpInput, { key: "Enter" });

    fireEvent.change(cpInput, { target: { value: "35700" } });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter" }));

    // Chips are displayed and removable
    expect(
      screen.getByRole("button", { name: /Retirer le code postal 35000/i }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /Retirer le code postal 35700/i }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /^Enregistrer$/i }));

    expect(
      await screen.findByText(
        /Tes préférences de déplacement sont enregistrées/i,
      ),
    ).toBeTruthy();

    expect(saveSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        enabled: true,
        travelBufferMinutes: 30,
        arrivalWindowMinutes: 30,
        travelFeeCents: 1500,
        zones: [
          {
            weekday: 3,
            label: "Mercredi · 35000",
            postalCodes: ["35000", "35700"],
          },
        ],
      }),
    );

    // "À domicile" mode automatically marks all services as mobile
    expect(setAllServicesMobileSpy).toHaveBeenCalledWith({ isMobile: true });
  });

  it("shows per-service À domicile toggles when 'Les deux' is chosen and calls setServiceMobileAction", async () => {
    setServiceMobileSpy.mockResolvedValueOnce({
      ok: true,
      data: { ...SAMPLE_SERVICES[0], isMobile: true },
    });

    render(
      <TravelSettingsEditor
        initialSettings={{
          enabled: false,
          travelBufferMinutes: 0,
          arrivalWindowMinutes: 0,
          travelFeeCents: 0,
          requireAccessNotes: false,
          enRouteEtaMinutes: 15,
          zones: [],
        }}
        initialServices={SAMPLE_SERVICES}
      />,
    );

    fireEvent.click(screen.getByRole("radio", { name: /Les deux/i }));

    const toggle = screen.getByRole("switch", {
      name: /À domicile pour Pose gel complète/i,
    });
    fireEvent.click(toggle);

    expect(setServiceMobileSpy).toHaveBeenCalledWith({
      serviceId: SAMPLE_SERVICES[0]!.id,
      isMobile: true,
    });
  });
});
