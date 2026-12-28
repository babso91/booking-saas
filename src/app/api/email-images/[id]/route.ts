import { z } from "zod";

import { EMAIL_IMAGE_BUCKET } from "@/features/notifications/look/images";
import { photoNotFound } from "@/features/sites/photos/http";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

const YEAR = 31_536_000;

// GET /api/email-images/:id — an image of an email, without a session: mail
// apps fetch it. The id is random and its image never changes.
export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/email-images/[id]">,
) {
  const id = z.uuid().safeParse((await ctx.params).id);
  if (!id.success) return photoNotFound();
  const { data } = await createAdminSupabaseClient()
    .storage.from(EMAIL_IMAGE_BUCKET)
    .download(id.data);
  if (!data) return photoNotFound();
  return new Response(await data.arrayBuffer(), {
    headers: {
      "Content-Type": data.type,
      "Cache-Control": `public, max-age=${YEAR}, s-maxage=${YEAR}, immutable`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      // Shown inside webmails.
      "Cross-Origin-Resource-Policy": "cross-origin",
    },
  });
}
