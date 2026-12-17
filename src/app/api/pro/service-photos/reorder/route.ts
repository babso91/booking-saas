import { z } from "zod";

import { requireReadyBusiness } from "@/features/auth/data/guards";
import { reorderServicePhotos } from "@/features/service-photos/data/service-photos";
import { validationException } from "@/lib/errors";
import { jsonError, jsonOk, readJsonBody } from "@/lib/http";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const reorderSchema = z.object({
  serviceId: z.string().uuid(),
  photoIds: z.array(z.string().uuid()).min(1).max(3),
});

// PATCH /api/pro/service-photos/reorder
export async function PATCH(request: Request) {
  try {
    const { business } = await requireReadyBusiness();
    const body = await readJsonBody(request);
    const parsed = reorderSchema.safeParse(body);
    if (!parsed.success) {
      throw validationException(parsed.error);
    }

    const client = await createServerSupabaseClient();
    await reorderServicePhotos({
      client,
      businessId: business.id,
      serviceId: parsed.data.serviceId,
      photoIds: parsed.data.photoIds,
    });

    return jsonOk({ reordered: true });
  } catch (error) {
    return jsonError(error);
  }
}
