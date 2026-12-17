import { beforeEach, describe, expect, it, vi } from "vitest";

import { NO_STORE, PUBLIC_PHOTO_CACHE } from "@/features/sites/photos/http";

const resolveMock = vi.fn();
const downloadMock = vi.fn();

vi.mock("@/features/service-photos/data/service-photos", () => ({
  resolvePublicServicePhoto: (...args: unknown[]) => resolveMock(...args),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => ({
    storage: {
      from: () => ({
        download: (...args: unknown[]) => downloadMock(...args),
      }),
    },
  }),
}));

import { GET } from "./route";

const VALID_ID = "11111111-1111-4111-8111-111111111111";

describe("GET /api/public/service-photos/[slug]/[photoId]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 404 with Cache-Control: no-store when parameters are invalid or missing", async () => {
    const invalid = await GET(new Request("http://localhost/test"), {
      params: Promise.resolve({ slug: "atelier-mila", photoId: "not-a-uuid" }),
    });
    expect(invalid.status).toBe(404);
    expect(invalid.headers.get("Cache-Control")).toBe(NO_STORE);

    resolveMock.mockResolvedValueOnce(null);
    const missing = await GET(new Request("http://localhost/test"), {
      params: Promise.resolve({ slug: "atelier-mila", photoId: VALID_ID }),
    });
    expect(missing.status).toBe(404);
    expect(missing.headers.get("Cache-Control")).toBe(NO_STORE);
  });

  it("serves photos with PUBLIC_PHOTO_CACHE, sandbox CSP, and same-site CORP", async () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    resolveMock.mockResolvedValueOnce({
      storagePath: "biz/svc/photo.webp",
      mimeType: "image/webp",
    });
    downloadMock.mockResolvedValueOnce({
      data: { arrayBuffer: async () => bytes.buffer },
      error: null,
    });

    const res = await GET(new Request("http://localhost/test"), {
      params: Promise.resolve({ slug: "atelier-mila", photoId: VALID_ID }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe(PUBLIC_PHOTO_CACHE);
    expect(res.headers.get("Content-Security-Policy")).toBe(
      "default-src 'none'; sandbox",
    );
    expect(res.headers.get("Cross-Origin-Resource-Policy")).toBe("same-site");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Content-Type")).toBe("image/webp");
  });
});
