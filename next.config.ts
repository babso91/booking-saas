import type { NextConfig } from "next";

// The simulation of her booking (Higani point 43) runs in its own document.
// The browser itself keeps it from writing: two policies, both applied.
// From this site only, and only to the public reads of a business; no form
// is ever sent. Whatever its code does, it reaches no other route.
const SIMULATION_POLICY = [
  "connect-src 'self'; form-action 'none'; frame-ancestors 'self'",
  "connect-src *:*/api/public/businesses/ *:*/api/sites/photos/",
].join(", ");

const EVERYWHERE = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];
// Never shown inside another site, where a click could be stolen; a business's
// public page may be (its own website).
const PRIVATE_PAGES = [
  "app",
  "onboarding",
  "login",
  "signup",
  "invitation",
  "equipe",
  "nouveau-mot-de-passe",
  "espace",
  "devis",
];
const NOT_FRAMED = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
];

const nextConfig: NextConfig = {
  // The Docker image (Dockerfile) runs the standalone server; elsewhere
  // (dev, CI, next start) the default output is unchanged.
  ...(process.env.NEXT_OUTPUT === "standalone" ? { output: "standalone" } : {}),
  ...(process.env.DASHBOARD_PREVIEW === "1"
    ? { devIndicators: false as const }
    : {}),
  poweredByHeader: false,
  reactStrictMode: true,
  typedRoutes: true,
  async headers() {
    return [
      { source: "/:path*", headers: EVERYWHERE },
      ...PRIVATE_PAGES.map((page) => ({
        source: `/${page}/:path*`,
        headers: NOT_FRAMED,
      })),
      // In development, its own reloading needs a socket.
      ...(process.env.NODE_ENV === "production"
        ? [
            {
              source: "/app/site/apercu",
              headers: [
                { key: "Content-Security-Policy", value: SIMULATION_POLICY },
              ],
            },
          ]
        : []),
    ];
  },
};

export default nextConfig;
