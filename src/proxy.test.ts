import { NextRequest, NextResponse } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { customHostResponse } from "@/features/domains-server/custom-host";

import { proxy } from "./proxy";

vi.mock("@/features/domains-server/custom-host", () => ({
  customHostResponse: vi.fn(async () => null),
}));
vi.mock("@/lib/supabase/proxy", () => ({
  refreshSupabaseSession: async () => NextResponse.next(),
}));

const robots = async (path: string) =>
  (await proxy(new NextRequest(`https://higani.test${path}`))).headers.get(
    "X-Robots-Tag",
  );

describe("search engines (Higani point 26)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each(["/", "/b/studio-mila", "/app", "/espace/x/rendez-vous", "/login"])(
    "a test environment refuses them everywhere: %s",
    async (path) => {
      vi.stubEnv("PUBLIC_SITES_INDEXABLE", "");
      expect(await robots(path)).toBe("noindex");
    },
  );

  it.each([
    ["/b/studio-mila", null],
    ["/b/studio-mila/opengraph-image", "noindex"],
    ["/api/public/businesses/studio-mila/site/photos/x/1200", "noindex"],
    ["/", "noindex"],
    ["/app", "noindex"],
    ["/app/site/apercu", "noindex"],
    ["/apercu/mini-site", "noindex"],
    ["/espace/x/rendez-vous", "noindex"],
    ["/login", "noindex"],
    ["/invitation", "noindex"],
    ["/api/bookings", "noindex"],
    ["/bonjour", "noindex"],
  ])("in production, her public pages only: %s", async (path, expected) => {
    vi.stubEnv("PUBLIC_SITES_INDEXABLE", "true");
    expect(await robots(path)).toBe(expected);
  });

  it("her own domain's home is her page", async () => {
    vi.stubEnv("PUBLIC_SITES_INDEXABLE", "true");
    vi.stubEnv("SITE_DOMAINS_ENABLED", "true");
    vi.mocked(customHostResponse).mockResolvedValue(NextResponse.next());
    expect(await robots("/")).toBe(null);
    expect(await robots("/desinscription")).toBe("noindex");
  });
});
