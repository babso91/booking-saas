import { z } from "zod";

import { businessSlugSchema } from "@/features/businesses/schemas/slug";
import { resolvePublicServicePhoto } from "@/features/service-photos/data/service-photos";
import { SERVICE_PHOTO_BUCKET } from "@/features/service-photos/lib/photo-bytes";
import {
  NO_STORE,
  PUBLIC_PHOTO_CACHE,
  photoNotFound,
} from "@/features/sites/photos/http";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { AppSupabaseClient } from "@/lib/supabase/types";

const photoIdSchema = z.string().uuid();

// GET /api/public/service-photos/[slug]/[photoId]
// Streams a service photo from the private Storage bucket only when the
// business is published (private.business_id_by_slug) and the service is active.
export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string; photoId: string }> },
) {
  const { slug, photoId } = await context.params;
  const parsedSlug = businessSlugSchema.safeParse(slug);
  const parsedId = photoIdSchema.safeParse(photoId);

  if (!parsedSlug.success || !parsedId.success) {
    return photoNotFound();
  }

  try {
    const adminClient = createAdminSupabaseClient() as AppSupabaseClient;
    const resolved = await resolvePublicServicePhoto(
      adminClient,
      parsedSlug.data,
      parsedId.data,
    );

    if (!resolved) {
      return photoNotFound();
    }

    const download = await adminClient.storage
      .from(SERVICE_PHOTO_BUCKET)
      .download(resolved.storagePath);

    if (download.error || !download.data) {
      return photoNotFound();
    }

    const body = await download.data.arrayBuffer();
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": resolved.mimeType,
        "Content-Length": String(body.byteLength),
        "Cache-Control": PUBLIC_PHOTO_CACHE,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cross-Origin-Resource-Policy": "same-site",
      },
    });
  } catch {
    return new Response(null, {
      status: 500,
      headers: { "Cache-Control": NO_STORE },
    });
  }
}
