import "server-only";

import sharp from "sharp";

import { AppException } from "@/lib/errors";
import { databaseException } from "@/lib/supabase/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";

import { EMAIL_IMAGES, type EmailImageKind } from "./schemas";

export const EMAIL_IMAGE_BUCKET = "email-images";
const MAX_HEIGHT = 2000;
const MAX_FRAMES = 90;

/** The image's real type, or `email_image_invalid`. */
export async function inspectEmailImage(input: Buffer, kind: EmailImageKind) {
  const rule = EMAIL_IMAGES[kind];
  const image = await sharp(input, { animated: true })
    .metadata()
    .catch(() => null);
  if (
    !image ||
    !rule.formats.includes(image.format) ||
    image.width > rule.maxWidth ||
    (image.pageHeight ?? image.height) > MAX_HEIGHT ||
    (image.pages ?? 1) > MAX_FRAMES ||
    // Drawn by her browser: a photo's own details (a place…) never go out.
    image.exif ||
    image.xmp
  ) {
    throw new AppException("email_image_invalid");
  }
  return `image/${image.format}`;
}

/** Stores one image for `client`'s business: its id, for the look. */
export async function addEmailImage(
  client: AppSupabaseClient,
  admin: AppSupabaseClient,
  businessId: string,
  kind: EmailImageKind,
  input: Buffer,
): Promise<string> {
  const contentType = await inspectEmailImage(input, kind);
  const { data: id, error } = await client.rpc("email_image_add", {
    p_business_id: businessId,
    p_kind: kind,
  });
  if (error) throw databaseException(error);
  const stored = await admin.storage
    .from(EMAIL_IMAGE_BUCKET)
    .upload(id, input, { contentType });
  // Announced without a file: never saved, gone at the cleanup.
  if (stored.error) throw stored.error;
  return id;
}

/** The files first, then their rows: one left is tried again. */
export async function purgeEmailImages(
  admin: AppSupabaseClient,
  limit = 200,
): Promise<number> {
  const { data: ids, error } = await admin.rpc("email_images_to_purge", {
    p_limit: limit,
  });
  if (error) throw databaseException(error);
  if (ids.length === 0) return 0;
  const removed = await admin.storage.from(EMAIL_IMAGE_BUCKET).remove(ids);
  if (removed.error) throw removed.error;
  const done = await admin.rpc("email_images_purged", { p_ids: ids });
  if (done.error) throw databaseException(done.error);
  return ids.length;
}
