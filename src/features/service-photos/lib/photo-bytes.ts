export type ServicePhotoMime = "image/jpeg" | "image/png" | "image/webp";

export const SERVICE_PHOTO_BUCKET = "service-photos";
export const MAX_SERVICE_PHOTO_BYTES = 3 * 1024 * 1024; // 3 Mo
export const MAX_PHOTOS_PER_SERVICE = 3;

export type PhotoInspectionResult =
  | {
      ok: true;
      mimeType: ServicePhotoMime;
      extension: "jpg" | "png" | "webp";
      sizeBytes: number;
    }
  | {
      ok: false;
      message: string;
    };

/**
 * Verifies real image format via magic bytes (never trusts client MIME header).
 */
export function inspectServicePhotoBytes(
  bytes: Uint8Array,
): PhotoInspectionResult {
  if (bytes.byteLength === 0) {
    return { ok: false, message: "Le fichier image est vide." };
  }
  if (bytes.byteLength > MAX_SERVICE_PHOTO_BYTES) {
    return {
      ok: false,
      message: "La photo dépasse la taille maximale de 3 Mo.",
    };
  }

  // JPEG: FF D8 FF
  if (
    bytes.byteLength >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return {
      ok: true,
      mimeType: "image/jpeg",
      extension: "jpg",
      sizeBytes: bytes.byteLength,
    };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return {
      ok: true,
      mimeType: "image/png",
      extension: "png",
      sizeBytes: bytes.byteLength,
    };
  }

  // WebP: RIFF....WEBP
  if (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return {
      ok: true,
      mimeType: "image/webp",
      extension: "webp",
      sizeBytes: bytes.byteLength,
    };
  }

  return {
    ok: false,
    message: "Format non reconnu (JPEG, PNG ou WebP uniquement).",
  };
}

export function buildServicePhotoStoragePath(params: {
  businessId: string;
  serviceId: string;
  photoId: string;
  extension: "jpg" | "png" | "webp";
}): string {
  return `${params.businessId}/${params.serviceId}/${params.photoId}.${params.extension}`;
}

export function publicServicePhotoUrl(slug: string, photoId: string): string {
  return `/api/public/service-photos/${encodeURIComponent(slug)}/${encodeURIComponent(photoId)}`;
}
