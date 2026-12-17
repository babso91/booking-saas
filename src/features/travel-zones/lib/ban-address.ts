/**
 * Free French official address autocomplete client backed by the
 * Base Adresse Nationale (https://api-adresse.data.gouv.fr).
 * Zero API key, zero cost per request.
 */

export type AddressSuggestion = {
  /** Full formatted French label, e.g. "12 Rue de la Paix 35000 Rennes". */
  label: string;
  /** Street line without postcode/city, e.g. "12 Rue de la Paix". */
  street: string;
  postalCode: string;
  city: string;
  lat: number;
  lng: number;
  score: number;
};

type BanFeature = {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    label?: string;
    name?: string;
    postcode?: string;
    city?: string;
    score?: number;
  };
};

type BanResponse = {
  features?: BanFeature[];
};

const BAN_ENDPOINT = "https://api-adresse.data.gouv.fr/search/";
const DEFAULT_TIMEOUT_MS = 4000;

export async function searchFrenchAddresses(
  params: { query: string; postcode?: string; limit?: number },
  options?: { fetchImpl?: typeof fetch; timeoutMs?: number },
): Promise<AddressSuggestion[]> {
  const q = params.query.trim();
  if (q.length < 3) return [];

  const url = new URL(BAN_ENDPOINT);
  url.searchParams.set("q", q);
  url.searchParams.set(
    "limit",
    String(Math.min(8, Math.max(1, params.limit ?? 5))),
  );
  url.searchParams.set("autocomplete", "1");
  if (params.postcode && /^[0-9]{5}$/.test(params.postcode.trim())) {
    url.searchParams.set("postcode", params.postcode.trim());
  }

  const fetchImpl = options?.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    options?.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  );

  try {
    const response = await fetchImpl(url.toString(), {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
    });

    if (!response.ok) {
      return [];
    }

    const payload = (await response.json()) as BanResponse;
    const features = Array.isArray(payload.features) ? payload.features : [];

    const suggestions: AddressSuggestion[] = [];
    for (const feature of features) {
      const props = feature.properties;
      const coords = feature.geometry?.coordinates;
      if (
        !props?.label ||
        !props.postcode ||
        !/^[0-9]{5}$/.test(props.postcode) ||
        !props.city ||
        !Array.isArray(coords) ||
        coords.length < 2
      ) {
        continue;
      }

      const [lng, lat] = coords;
      if (typeof lat !== "number" || typeof lng !== "number") continue;

      suggestions.push({
        label: props.label,
        street: props.name || props.label,
        postalCode: props.postcode,
        city: props.city,
        lat,
        lng,
        score: typeof props.score === "number" ? props.score : 0,
      });
    }

    return suggestions;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
