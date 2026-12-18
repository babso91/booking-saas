import "server-only";

import { NextResponse, type NextRequest } from "next/server";

import { canonicalHost } from "@/features/domains-server/route-cache";
import { PERMANENT_HOSTS } from "@/features/public-address/address";
import { getPublicEnv } from "@/lib/env/public";

// The host printed in her QR code (docs/PUBLIC_ADDRESS_CONTRACT.md) serves
// her permanent address, /Q/<code>, and what its pages need. Anything else
// goes to the same path on the app's host, where sessions live: nobody signs
// in on higani.com. null: another host, or the app itself lives there.
export function permanentHostResponse(
  request: NextRequest,
): NextResponse | null {
  const host = canonicalHost(request.headers.get("host") ?? "");
  if (!PERMANENT_HOSTS.includes(host)) return null;
  const app = new URL(getPublicEnv().NEXT_PUBLIC_APP_URL);
  if (PERMANENT_HOSTS.includes(app.host)) return null;
  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith("/Q/") || pathname.startsWith("/_next/")) {
    return NextResponse.next();
  }
  return NextResponse.redirect(new URL(pathname + search, app.origin), 307);
}
