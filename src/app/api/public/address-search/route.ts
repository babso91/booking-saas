import type { NextRequest } from "next/server";

import { searchFrenchAddresses } from "@/features/travel-zones/lib/ban-address";
import { addressSearchQuerySchema } from "@/features/travel-zones/schemas/travel";
import { validationException } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";

// GET /api/public/address-search?q=12+rue+de+la+paix&postcode=35000&limit=5
// Proxies the official free French BAN API (api-adresse.data.gouv.fr).
export async function GET(request: NextRequest) {
  try {
    const parsed = addressSearchQuerySchema.safeParse({
      q: request.nextUrl.searchParams.get("q") ?? "",
      postcode: request.nextUrl.searchParams.get("postcode") ?? undefined,
      limit: request.nextUrl.searchParams.get("limit") ?? undefined,
    });

    if (!parsed.success) {
      throw validationException(parsed.error);
    }

    const suggestions = await searchFrenchAddresses({
      query: parsed.data.q,
      postcode: parsed.data.postcode,
      limit: parsed.data.limit,
    });

    return jsonOk({ suggestions });
  } catch (error) {
    return jsonError(error);
  }
}
