// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_TRAVEL_SETTINGS } from "../data/travel";
import { TravelSettingsEditor } from "./travel-settings-editor";

const saveSpy = vi.fn().mockResolvedValue({
  ok: true,
  data: { ...DEFAULT_TRAVEL_SETTINGS, enabled: true },
});

vi.mock("../actions/travel", () => ({
  saveTravelSettingsAction: (...args: unknown[]) => saveSpy(...args),
}));

vi.mock("../data/travel", () => ({
  DEFAULT_TRAVEL_SETTINGS: {
    enabled: false,
    travelBufferMinutes: 0,
    arrivalWindowMinutes: 0,
    travelFeeCents: 0,
    requireAccessNotes: false,
    enRouteEtaMinutes: 15,
    zones: [],
  },
}));

afterEach(() => {
  cleanup();
  saveSpy.mockClear();
});

describe("TravelSettingsEditor", () => {
  it("lets a pro enable mobile mode, add a tour zone, and submit parsed postal codes", async () => {
    render(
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
      />,
    );

    const toggle = screen.getByRole("switch", {
      name: /Activer les interventions à domicile/i,
    });
    fireEvent.click(toggle);

    fireEvent.click(
      screen.getByRole("button", { name: /\+ Ajouter un secteur/i }),
    );

    const labelInput = screen.getByPlaceholderText(/Ex\. Rennes Nord/i);
    const codesInput = screen.getByPlaceholderText(/35000, 35700, 35830/i);

    fireEvent.change(labelInput, { target: { value: "Rennes Nord" } });
    fireEvent.change(codesInput, { target: { value: "35000, 35700" } });

    fireEvent.click(
      screen.getByRole("button", { name: /Enregistrer les réglages/i }),
    );

    expect(await screen.findByText(/Réglages enregistrés/i)).toBeTruthy();
    expect(saveSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        enabled: true,
        travelBufferMinutes: 20,
        arrivalWindowMinutes: 30,
        travelFeeCents: 1500,
        zones: [
          {
            weekday: 1,
            label: "Rennes Nord",
            postalCodes: ["35000", "35700"],
          },
        ],
      }),
    );
  });
});
