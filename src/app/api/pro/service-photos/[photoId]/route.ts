import { z } from "zod";

import { requireReadyBusiness } from "@/features/auth/data/guards";
import { deleteServicePhoto } from "@/features/service-photos/data/service-photos";
import { validationException } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { AppSupabaseClient } from "@/lib/supabase/types";

const paramsSchema = z.object({
  photoId: z.string().uuid(),
});

// DELETE /api/pro/service-photos/[photoId]
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ photoId: string }> },
) {
  try {
    const { business } = await requireReadyBusiness();
    const parsed = paramsSchema.safeParse(await context.params);
    if (!parsed.success) {
      throw validationException(parsed.error);
    }

    const client = await createServerSupabaseClient();
    const adminClient = createAdminSupabaseClient() as AppSupabaseClient;
    const deleted = await deleteServicePhoto({
      client,
      adminClient,
      businessId: business.id,
      photoId: parsed.data.photoId,
    });

    return jsonOk({ deleted });
  } catch (error) {
    return jsonError(error);
  }
}
