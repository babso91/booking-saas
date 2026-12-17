import { describe, expect, it, vi } from "vitest";

import { searchFrenchAddresses } from "./ban-address";

describe("searchFrenchAddresses (BAN API)", () => {
  it("skips queries shorter than 3 chars without fetching", async () => {
    const fetchMock = vi.fn();
    const res = await searchFrenchAddresses(
      { query: "12" },
      { fetchImpl: fetchMock as unknown as typeof fetch },
    );
    expect(res).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps valid BAN GeoJSON features and filters incomplete ones", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [
          {
            geometry: { coordinates: [-1.6778, 48.1173] },
            properties: {
              label: "12 Rue de la Paix 35000 Rennes",
              name: "12 Rue de la Paix",
              postcode: "35000",
              city: "Rennes",
              score: 0.91,
            },
          },
          {
            geometry: { coordinates: [2.35, 48.85] },
            properties: {
              label: "Incomplete item",
              postcode: "75",
              city: "Paris",
            },
          },
        ],
      }),
    });

    const res = await searchFrenchAddresses(
      { query: "12 rue de la paix", postcode: "35000", limit: 5 },
      { fetchImpl: fetchMock as unknown as typeof fetch },
    );

    expect(fetchMock).toHaveBeenCalledOnce();
    const calledUrl = String(fetchMock.mock.calls[0]?.[0]);
    expect(calledUrl).toContain("api-adresse.data.gouv.fr/search/");
    expect(calledUrl).toContain("postcode=35000");

    expect(res).toEqual([
      {
        label: "12 Rue de la Paix 35000 Rennes",
        street: "12 Rue de la Paix",
        postalCode: "35000",
        city: "Rennes",
        lat: 48.1173,
        lng: -1.6778,
        score: 0.91,
      },
    ]);
  });

  it("returns empty array cleanly when upstream BAN fails", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 503 });
    const res = await searchFrenchAddresses(
      { query: "12 rue de la paix" },
      { fetchImpl: fetchMock as unknown as typeof fetch },
    );
    expect(res).toEqual([]);
  });
});
