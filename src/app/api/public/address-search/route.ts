import type { NextRequest } from "next/server";

import { searchFrenchAddresses } from "@/features/travel-zones/lib/ban-address";
import { createIpRateLimiter } from "@/features/travel-zones/lib/rate-limit";
import { addressSearchQuerySchema } from "@/features/travel-zones/schemas/travel";
import { trustedClientIp } from "@/lib/client-identity";
import { AppException, validationException } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";

const addressSearchLimiter = createIpRateLimiter({
  maxRequests: 30,
  windowMs: 60_000,
});

// GET /api/public/address-search?q=12+rue+de+la+paix&postcode=35000&limit=5
// Proxies the official free French BAN API (api-adresse.data.gouv.fr),
// rate-limited per trusted client IP to protect our shared egress quota.
export async function GET(request: NextRequest) {
  try {
    const clientIp = trustedClientIp(request);
    const limit = addressSearchLimiter.check(clientIp);
    if (!limit.allowed) {
      throw new AppException("rate_limited");
    }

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
