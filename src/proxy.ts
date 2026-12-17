import type { NextRequest } from "next/server";

import { domainRoutingEnabled } from "@/features/domains-server/config";
import { customHostResponse } from "@/features/domains-server/custom-host";
import { permanentHostResponse } from "@/features/public-address/permanent-host";
import { publicSitesIndexable } from "@/lib/env/server";
import { refreshSupabaseSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  // The QR's host (higani.com): its addresses only, no session there.
  const permanent = permanentHostResponse(request);
  // Her own domains (SITE_DOMAINS_ENABLED=true): her public page only.
  const custom =
    !permanent && domainRoutingEnabled()
      ? await customHostResponse(request)
      : null;
  const response =
    permanent ?? custom ?? (await refreshSupabaseSession(request));
  // Search engines (Higani 26): her public pages only, and only where
  // indexing is turned on. Each page then says if it wants it; a photo
  // cannot say it, so none is listed by itself.
  const { pathname } = request.nextUrl;
  const listable =
    publicSitesIndexable() &&
    (/^\/b\/[^/]+$/.test(pathname) || (custom !== null && pathname === "/"));
  if (!listable) response.headers.set("X-Robots-Tag", "noindex");
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
