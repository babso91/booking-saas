import { describe, expect, it } from "vitest";

import {
  buildBookingPhotoStoragePath,
  detectImageMimeFromBytes,
  inspectPhotoBytes,
  validatePhotoBatchCount,
} from "./photo-validation";
import { MAX_PHOTO_BYTES } from "../schemas/request";

describe("detectImageMimeFromBytes & inspectPhotoBytes", () => {
  it("recognizes valid JPEG, PNG, and WebP headers by magic bytes", () => {
    const jpeg = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
    ]);
    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x10, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
    ]);

    expect(detectImageMimeFromBytes(jpeg)).toEqual({
      mimeType: "image/jpeg",
      extension: "jpg",
    });
    expect(detectImageMimeFromBytes(png)).toEqual({
      mimeType: "image/png",
      extension: "png",
    });
    expect(detectImageMimeFromBytes(webp)).toEqual({
      mimeType: "image/webp",
      extension: "webp",
    });

    expect(inspectPhotoBytes(jpeg)).toMatchObject({
      ok: true,
      mimeType: "image/jpeg",
      extension: "jpg",
      sizeBytes: 12,
    });
  });

  it("rejects spoofed SVG/HTML, empty files, and > 2 MB files", () => {
    const svg = new TextEncoder().encode(
      "<svg xmlns='http://www.w3.org/2000/svg'></svg>",
    );
    expect(inspectPhotoBytes(svg)).toMatchObject({
      ok: false,
      code: "unsupported_format",
    });

    expect(inspectPhotoBytes(new Uint8Array(0))).toMatchObject({
      ok: false,
      code: "empty_file",
    });

    const huge = new Uint8Array(MAX_PHOTO_BYTES + 1);
    huge[0] = 0xff;
    huge[1] = 0xd8;
    huge[2] = 0xff;
    expect(inspectPhotoBytes(huge)).toMatchObject({
      ok: false,
      code: "file_too_large",
    });
  });

  it("enforces max 4 photos per request and builds traversal-safe storage paths", () => {
    expect(validatePhotoBatchCount(4)).toBeNull();
    expect(validatePhotoBatchCount(5)).toMatchObject({
      ok: false,
      code: "too_many_photos",
    });

    const path = buildBookingPhotoStoragePath({
      businessId: "11111111-1111-4111-8111-111111111111",
      requestId: "22222222-2222-4222-8222-222222222222",
      photoId: "33333333-3333-4333-8333-333333333333",
      extension: "webp",
    });
    expect(path).toBe(
      "11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/33333333-3333-4333-8333-333333333333.webp",
    );

    expect(() =>
      buildBookingPhotoStoragePath({
        businessId: "../escape",
        requestId: "22222222-2222-4222-8222-222222222222",
        photoId: "33333333-3333-4333-8333-333333333333",
        extension: "jpg",
      }),
    ).toThrow();
  });
});
