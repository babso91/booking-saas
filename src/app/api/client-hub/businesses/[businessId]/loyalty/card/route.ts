import type { NextRequest } from "next/server";

import { withClientHubSession } from "@/features/client-hub/data/route";
import { businessIdSchema } from "@/features/client-hub/schemas/client-hub";
import { getHubLoyaltyCard } from "@/features/loyalty/card/data";
import { AppException } from "@/lib/errors";

// GET /api/client-hub/businesses/:businessId/loyalty/card — { look }, null:
// the standard card.
export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/client-hub/businesses/[businessId]/loyalty/card">,
) {
  return withClientHubSession(request, async (admin, token) => {
    const businessId = businessIdSchema.safeParse(
      (await ctx.params).businessId,
    );
    if (!businessId.success) throw new AppException("client_hub_not_found");
    return { look: await getHubLoyaltyCard(admin, token, businessId.data) };
  });
}
