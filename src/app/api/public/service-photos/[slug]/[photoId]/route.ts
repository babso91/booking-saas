import { NextResponse } from "next/server";
import { z } from "zod";

import { businessSlugSchema } from "@/features/businesses/schemas/slug";
import { resolvePublicServicePhoto } from "@/features/service-photos/data/service-photos";
import { SERVICE_PHOTO_BUCKET } from "@/features/service-photos/lib/photo-bytes";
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
    return new NextResponse(null, { status: 404 });
  }

  try {
    const adminClient = createAdminSupabaseClient() as AppSupabaseClient;
    const resolved = await resolvePublicServicePhoto(
      adminClient,
      parsedSlug.data,
      parsedId.data,
    );

    if (!resolved) {
      return new NextResponse(null, { status: 404 });
    }

    const download = await adminClient.storage
      .from(SERVICE_PHOTO_BUCKET)
      .download(resolved.storagePath);

    if (download.error || !download.data) {
      return new NextResponse(null, { status: 404 });
    }

    const body = await download.data.arrayBuffer();
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": resolved.mimeType,
        "Content-Length": String(body.byteLength),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
      },
    });
  } catch {
    return new NextResponse(null, { status: 500 });
  }
}
