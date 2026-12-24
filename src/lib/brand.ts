// Product identity used across the auth and onboarding surfaces.
export const brand = {
  name: "Higani",
} as const;

// Host shown in booking-link previews ("app.higani.com/b/studio-mila"). Derived
// from the canonical app URL when available so previews match production.
export function bookingHost(): string {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;

  if (appUrl) {
    try {
      return new URL(appUrl).host;
    } catch {
      // Fall through to the placeholder host.
    }
  }

  return "app.higani.com";
}

// Full public URL of a booking page, for copying and sharing.
export function bookingUrl(slug: string): string {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  let origin = "https://app.higani.com";

  if (appUrl) {
    try {
      origin = new URL(appUrl).origin;
    } catch {
      // Keep the placeholder origin.
    }
  }

  return `${origin}/b/${slug}`;
}
