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

describe("the QR's host, higani.com (Higani point 30)", () => {
  afterEach(() => vi.unstubAllEnvs());

  const on = async (host: string, path: string) => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.higani.com");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.higani.test");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "publishable");
    return proxy(
      new NextRequest(`https://${host}${path}`, { headers: { host } }),
    );
  };

  it.each(["higani.com", "WWW.Higani.com:443"])(
    "serves her permanent address there, without a session: %s",
    async (host) => {
      const response = await on(host, "/Q/ABCDEFGH23");
      expect(response.headers.get("location")).toBe(null);
      expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
      expect(vi.mocked(customHostResponse)).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["/", "https://app.higani.com/"],
    ["/login?next=%2Fapp", "https://app.higani.com/login?next=%2Fapp"],
    ["/b/studio-mila", "https://app.higani.com/b/studio-mila"],
  ])("sends everything else to the app's host: %s", async (path, to) => {
    const response = await on("higani.com", path);
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(to);
  });

  it("leaves the app alone on its own host", async () => {
    const response = await on("app.higani.com", "/login");
    expect(response.headers.get("location")).toBe(null);
  });
});
