import type { NextRequest } from "next/server";

import { businessSlugSchema } from "@/features/businesses/schemas/slug";
import { getPublicTravelConfig } from "@/features/travel-zones/data/travel";
import { AppException, validationException } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { createPublicSupabaseClient } from "@/lib/supabase/public";

// GET /api/public/businesses/:slug/travel
// Returns public non-sensitive mobile/field configuration & tour zones.
export async function GET(
  _request: NextRequest,
  ctx: { params: Promise<{ slug: string }> },
) {
  try {
    const parsed = businessSlugSchema.safeParse((await ctx.params).slug);
    if (!parsed.success) {
      throw validationException(parsed.error);
    }

    const client = createPublicSupabaseClient();
    const travel = await getPublicTravelConfig(client, parsed.data);

    if (!travel) {
      throw new AppException("business_not_found");
    }

    return jsonOk({ travel });
  } catch (error) {
    return jsonError(error);
  }
}
