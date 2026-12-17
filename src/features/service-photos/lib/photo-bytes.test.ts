import { describe, expect, it } from "vitest";

import {
  buildServicePhotoStoragePath,
  inspectServicePhotoBytes,
  MAX_SERVICE_PHOTO_BYTES,
  publicServicePhotoUrl,
} from "./photo-bytes";

describe("service-photos magic-bytes validation", () => {
  it("accepts valid JPEG, PNG and WebP signatures", () => {
    expect(
      inspectServicePhotoBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])),
    ).toEqual({
      ok: true,
      mimeType: "image/jpeg",
      extension: "jpg",
      sizeBytes: 4,
    });

    expect(
      inspectServicePhotoBytes(
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      ),
    ).toEqual({
      ok: true,
      mimeType: "image/png",
      extension: "png",
      sizeBytes: 8,
    });

    expect(
      inspectServicePhotoBytes(
        new Uint8Array([
          0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42,
          0x50,
        ]),
      ),
    ).toEqual({
      ok: true,
      mimeType: "image/webp",
      extension: "webp",
      sizeBytes: 12,
    });
  });

  it("rejects empty, spoofed/SVG and oversized payloads", () => {
    expect(inspectServicePhotoBytes(new Uint8Array([]))).toMatchObject({
      ok: false,
    });
    expect(
      inspectServicePhotoBytes(new TextEncoder().encode("<svg></svg>")),
    ).toMatchObject({ ok: false });

    const tooBig = new Uint8Array(MAX_SERVICE_PHOTO_BYTES + 1);
    tooBig[0] = 0xff;
    tooBig[1] = 0xd8;
    tooBig[2] = 0xff;
    expect(inspectServicePhotoBytes(tooBig)).toMatchObject({ ok: false });
  });

  it("builds strict storage paths and public proxy URLs", () => {
    expect(
      buildServicePhotoStoragePath({
        businessId: "b-1",
        serviceId: "s-1",
        photoId: "p-1",
        extension: "webp",
      }),
    ).toBe("b-1/s-1/p-1.webp");

    expect(publicServicePhotoUrl("atelier-mila", "p-1")).toBe(
      "/api/public/service-photos/atelier-mila/p-1",
    );
  });
});
