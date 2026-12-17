import {
  MAX_PHOTO_BYTES,
  MAX_PHOTOS_PER_REQUEST,
  type AllowedPhotoMimeType,
} from "../schemas/request";

export type PhotoInspectionResult =
  | {
      ok: true;
      mimeType: AllowedPhotoMimeType;
      extension: "jpg" | "png" | "webp";
      sizeBytes: number;
    }
  | {
      ok: false;
      code:
        | "empty_file"
        | "file_too_large"
        | "unsupported_format"
        | "too_many_photos";
      message: string;
    };

/**
 * Detects real image format from leading magic bytes so spoofed Content-Type
 * headers or disguised SVG/HTML/executables are always rejected server-side.
 */
export function detectImageMimeFromBytes(bytes: Uint8Array): {
  mimeType: AllowedPhotoMimeType;
  extension: "jpg" | "png" | "webp";
} | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mimeType: "image/jpeg", extension: "jpg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mimeType: "image/png", extension: "png" };
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mimeType: "image/webp", extension: "webp" };
  }

  return null;
}

export function inspectPhotoBytes(bytes: Uint8Array): PhotoInspectionResult {
  if (bytes.byteLength === 0) {
    return {
      ok: false,
      code: "empty_file",
      message: "Une photo vide ne peut pas être envoyée.",
    };
  }

  if (bytes.byteLength > MAX_PHOTO_BYTES) {
    return {
      ok: false,
      code: "file_too_large",
      message: "Chaque photo doit peser au maximum 2 Mo.",
    };
  }

  const detected = detectImageMimeFromBytes(bytes);
  if (!detected) {
    return {
      ok: false,
      code: "unsupported_format",
      message: "Format non pris en charge (JPEG, PNG ou WebP uniquement).",
    };
  }

  return {
    ok: true,
    mimeType: detected.mimeType,
    extension: detected.extension,
    sizeBytes: bytes.byteLength,
  };
}

export function validatePhotoBatchCount(
  count: number,
): PhotoInspectionResult | null {
  if (count > MAX_PHOTOS_PER_REQUEST) {
    return {
      ok: false,
      code: "too_many_photos",
      message: `Maximum ${MAX_PHOTOS_PER_REQUEST} photos par demande.`,
    };
  }
  return null;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Generates a traversal-safe Supabase Storage object path scoped by business
 * and booking request IDs.
 */
export function buildBookingPhotoStoragePath(params: {
  businessId: string;
  requestId: string;
  photoId: string;
  extension: "jpg" | "png" | "webp";
}): string {
  if (
    !UUID_RE.test(params.businessId) ||
    !UUID_RE.test(params.requestId) ||
    !UUID_RE.test(params.photoId)
  ) {
    throw new Error("Invalid UUID segment for storage path.");
  }
  return `${params.businessId}/${params.requestId}/${params.photoId}.${params.extension}`;
}
