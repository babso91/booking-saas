import { z } from "zod";

import { requireReadyBusiness } from "@/features/auth/data/guards";
import { uploadServicePhoto } from "@/features/service-photos/data/service-photos";
import { AppException, validationException } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { AppSupabaseClient } from "@/lib/supabase/types";

const uploadFieldsSchema = z.object({
  serviceId: z.string().uuid("Prestation invalide."),
  altText: z.string().trim().max(200).optional(),
});

// POST /api/pro/service-photos (multipart/form-data: serviceId, file, altText?)
export async function POST(request: Request) {
  try {
    const { business } = await requireReadyBusiness();
    const formData = await request.formData();

    const parsed = uploadFieldsSchema.safeParse({
      serviceId: formData.get("serviceId"),
      altText: formData.get("altText") ?? undefined,
    });
    if (!parsed.success) {
      throw validationException(parsed.error);
    }

    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      throw new AppException("validation_error", {
        fieldErrors: { file: ["Veuillez sélectionner une image."] },
      });
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const client = await createServerSupabaseClient();
    const adminClient = createAdminSupabaseClient() as AppSupabaseClient;

    const photo = await uploadServicePhoto({
      client,
      adminClient,
      businessId: business.id,
      serviceId: parsed.data.serviceId,
      bytes,
      altText: parsed.data.altText ?? null,
    });

    return jsonOk({ photo }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
