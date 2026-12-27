import type { NextRequest } from "next/server";

import { withClientHubSession } from "@/features/client-hub/data/route";
import { businessIdSchema } from "@/features/client-hub/schemas/client-hub";
import { getHubLoyaltyCard } from "@/features/loyalty/card/data";
import { readLoyaltyCardLogo } from "@/features/sites/data/photos";
import {
  PRIVATE_PHOTO_CACHE,
  photoNotFound,
  photoResponse,
} from "@/features/sites/photos/http";
import { AppException } from "@/lib/errors";

// GET /api/client-hub/businesses/:businessId/loyalty/card/logo — the logo of
// the signed-in customer's card (WebP, 480 wide), site published or not.
export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/client-hub/businesses/[businessId]/loyalty/card/logo">,
) {
  return withClientHubSession(request, async (admin, token) => {
    const businessId = businessIdSchema.safeParse(
      (await ctx.params).businessId,
    );
    if (!businessId.success) throw new AppException("client_hub_not_found");
    const look = await getHubLoyaltyCard(admin, token, businessId.data);
    const body = look?.logo
      ? await readLoyaltyCardLogo(admin, businessId.data, look.logo)
      : null;
    return body ? photoResponse(body, PRIVATE_PHOTO_CACHE) : photoNotFound();
  });
}
