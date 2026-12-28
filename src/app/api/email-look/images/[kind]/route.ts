import { readDashboardImage } from "@/features/appearance/server/dashboard-media";
import { getBusinessContext } from "@/features/businesses/data/business-context";
import { emailImagePath } from "@/features/notifications/look/data";
import { addEmailImage } from "@/features/notifications/look/images";
import {
  EMAIL_IMAGES,
  emailImageKindSchema,
} from "@/features/notifications/look/schemas";
import { AppException } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { AppSupabaseClient } from "@/lib/supabase/types";

// POST /api/email-look/images/:kind — one image of her emails, the file as
// the body (docs/EMAIL_LOOK_CONTRACT.md). It counts once a look names it.
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/email-look/images/[kind]">,
) {
  try {
    if (request.headers.get("sec-fetch-site") !== "same-origin") {
      throw new AppException("forbidden");
    }
    const kind = emailImageKindSchema.safeParse((await ctx.params).kind);
    if (!kind.success) throw new AppException("not_found");
    const client = await createServerSupabaseClient();
    const { businessId } = await getBusinessContext(client);

    const { maxBytes } = EMAIL_IMAGES[kind.data];
    const input =
      Number(request.headers.get("content-length")) > maxBytes
        ? null
        : await readDashboardImage(request, maxBytes);
    if (!input) throw new AppException("email_image_too_large");
    const id = await addEmailImage(
      client,
      createAdminSupabaseClient() as AppSupabaseClient,
      businessId,
      kind.data,
      input,
    );
    return jsonOk({ id, src: emailImagePath(id) }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
