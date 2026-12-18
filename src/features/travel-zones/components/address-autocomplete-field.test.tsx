// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AddressAutocompleteField } from "./address-autocomplete-field";

afterEach(cleanup);

const TRAVEL_CONFIG = {
  enabled: true,
  travelBufferMinutes: 30,
  arrivalWindowMinutes: 30 as const,
  travelFeeCents: 1500,
  requireAccessNotes: true,
  zones: [
    {
      id: "z-mon",
      weekday: 1,
      label: "Rennes Nord",
      postalCodes: ["35000", "35700"],
    },
    {
      id: "z-tue",
      weekday: 2,
      label: "Rennes Sud",
      postalCodes: ["35200"],
    },
  ],
};

describe("AddressAutocompleteField", () => {
  it("shows a green coverage confirmation when the postal code matches the chosen weekday", () => {
    render(
      <AddressAutocompleteField
        value={{
          address: "12 Rue de la Paix, 35700 Rennes",
          postalCode: "35700",
          city: "Rennes",
        }}
        onChange={vi.fn()}
        travelConfig={TRAVEL_CONFIG}
        selectedWeekday={1}
      />,
    );

    expect(
      screen.getByText(/Secteur couvert ce jour \(Rennes Nord\)/i),
    ).toBeTruthy();
  });

  it("warns and suggests allowed tour weekdays when postal code does not match the chosen weekday", () => {
    render(
      <AddressAutocompleteField
        value={{
          address: "5 Avenue Henri Fréville, 35200 Rennes",
          postalCode: "35200",
          city: "Rennes",
        }}
        onChange={vi.fn()}
        travelConfig={TRAVEL_CONFIG}
        selectedWeekday={1}
      />,
    );

    expect(screen.getByText(/Secteur non desservi ce jour-là/i)).toBeTruthy();
    expect(screen.getByText(/mardi/i)).toBeTruthy();
  });
});
