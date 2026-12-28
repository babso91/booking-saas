import "server-only";

import sharp from "sharp";
import type { OnboardedBusiness } from "@/features/auth/data/session";
import { realType } from "@/features/sites/photos/process";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  dashboardImageMaxBytes,
  dashboardMediaUrl,
  type DashboardMediaKind,
} from "../dashboard-media";

export const dashboardMediaBucket = () =>
  createAdminSupabaseClient().storage.from("dashboard-media");

export function dashboardMediaPath(
  business: OnboardedBusiness,
  kind: DashboardMediaKind,
) {
  return kind === "logo"
    ? `${business.id}/logo.webp`
    : `${business.id}/members/${business.membershipId}/wallpaper.webp`;
}

export async function readDashboardMedia(business: OnboardedBusiness) {
  const bucket = dashboardMediaBucket();
  async function urlFor(kind: DashboardMediaKind) {
    const { data } = await bucket.info(dashboardMediaPath(business, kind));
    return data
      ? dashboardMediaUrl(kind, business.membershipId, data.version)
      : null;
  }
  const [wallpaper, logo] = await Promise.all([
    urlFor("wallpaper"),
    urlFor("logo"),
  ]);
  return { wallpaper, logo };
}

/** The body, or null when it is empty or larger than `maxBytes`. */
export async function readDashboardImage(
  request: Request,
  maxBytes = dashboardImageMaxBytes,
) {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return null;
      }
      parts.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(parts);
}

export async function processDashboardImage(
  input: Buffer,
  kind: DashboardMediaKind,
) {
  const image = sharp(input, {
    limitInputPixels: 40_000_000,
    failOn: "error",
    pages: 1,
  });
  realType(await image.metadata());
  const edge = kind === "logo" ? 512 : 1920;
  return image
    .rotate()
    .toColorspace("srgb")
    .resize({
      width: edge,
      height: edge,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: kind === "logo" ? 92 : 82 })
    .toBuffer();
}
