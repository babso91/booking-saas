import { currentSessionState } from "@/features/auth/data/guards";
import {
  photoNotFound,
  photoResponse,
  PRIVATE_PHOTO_CACHE,
} from "@/features/sites/photos/http";
import {
  dashboardImageMaxBytes,
  dashboardMediaUrl,
} from "@/features/appearance/dashboard-media";
import {
  dashboardMediaBucket,
  dashboardMediaPath,
  processDashboardImage,
  readDashboardImage,
} from "@/features/appearance/server/dashboard-media";

type Context = RouteContext<"/api/dashboard/media/[kind]">;

async function resolve(request: Request, context: Context) {
  const { kind } = await context.params;
  if (kind !== "wallpaper" && kind !== "logo") return null;
  const session = await currentSessionState();
  const membership = new URL(request.url).searchParams.get("membre");
  if (
    session.status !== "ready" ||
    session.business.membershipId !== membership
  ) {
    return null;
  }
  return {
    kind,
    business: session.business,
  } as const;
}

function answer(
  status: number,
  data: { src: string | null } | { error: string },
) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": PRIVATE_PHOTO_CACHE },
  });
}

function refuse() {
  return answer(403, { error: "Tu n’as pas accès à ce réglage." });
}

async function writable(request: Request, context: Context) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return null;
  const media = await resolve(request, context);
  if (
    !media ||
    request.headers.get("x-higani-membership") !==
      media.business.membershipId ||
    (media.kind === "logo" && media.business.role === "practitioner")
  )
    return null;
  return media;
}

export async function GET(request: Request, context: Context) {
  const media = await resolve(request, context);
  if (!media) return photoNotFound();
  const { data } = await dashboardMediaBucket().download(
    dashboardMediaPath(media.business, media.kind),
  );
  if (!data) return photoNotFound();
  return photoResponse(await data.arrayBuffer(), PRIVATE_PHOTO_CACHE);
}

export async function POST(request: Request, context: Context) {
  const media = await writable(request, context);
  if (!media) return refuse();
  const tooLarge = () =>
    answer(413, { error: "Choisis un fichier de 4 Mo maximum." });
  if (Number(request.headers.get("content-length")) > dashboardImageMaxBytes) {
    return tooLarge();
  }
  const input = await readDashboardImage(request);
  if (!input) return tooLarge();
  let image: Buffer;
  try {
    image = await processDashboardImage(input, media.kind);
  } catch {
    return answer(422, {
      error: "Choisis une image JPEG, PNG, WebP ou AVIF lisible.",
    });
  }
  const { error } = await dashboardMediaBucket().upload(
    dashboardMediaPath(media.business, media.kind),
    image,
    { contentType: "image/webp", cacheControl: "0", upsert: true },
  );
  if (error)
    return answer(503, {
      error: "L’image n’a pas pu être enregistrée. Réessaie.",
    });
  return answer(200, {
    src: dashboardMediaUrl(
      media.kind,
      media.business.membershipId,
      crypto.randomUUID(),
    ),
  });
}

export async function DELETE(request: Request, context: Context) {
  const media = await writable(request, context);
  if (!media) return refuse();
  const { error } = await dashboardMediaBucket().remove([
    dashboardMediaPath(media.business, media.kind),
  ]);
  if (error)
    return answer(503, { error: "L’image n’a pas pu être retirée. Réessaie." });
  return answer(200, { src: null });
}
