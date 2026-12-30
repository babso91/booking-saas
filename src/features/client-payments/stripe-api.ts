import "server-only";
import { z } from "zod";
import { AppException } from "@/lib/errors";

/** The version tried in the sandbox on 29/12/2026 (accounts v2, cards). */
export const STRIPE_VERSION = "2026-12-16.endive";

type Call = {
  /** Names a write: asked twice, Stripe does it once. Absent: a read. */
  operation?: string;
  /** v2 addresses take JSON, v1 a form. */
  body?: object;
  /** Acts on this pro's account rather than on Higani's. */
  account?: string;
};
/** Calls Stripe for the platform; anything unexpected is one same refusal. */
export function platform(
  key: string,
  origin: string,
  http: typeof fetch = fetch,
) {
  if (
    !/^sk_(live|test)_/.test(key) ||
    (key.startsWith("sk_live_") && !origin.startsWith("https://"))
  )
    throw new AppException("booking_unavailable");
  return async (
    path: `v1/${string}` | `v2/${string}`,
    { operation, body, account }: Call = {},
  ): Promise<unknown> => {
    const json = path.startsWith("v2/");
    const res = await http("https://api.stripe.com/" + path, {
      method: operation ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + key,
        "Stripe-Version": STRIPE_VERSION,
        ...(account ? { "Stripe-Account": account } : {}),
        ...(operation
          ? {
              "Idempotency-Key": "higani:connect:" + operation,
              "Content-Type": json
                ? "application/json"
                : "application/x-www-form-urlencoded",
            }
          : {}),
      },
      body: !operation
        ? undefined
        : json
          ? JSON.stringify(body)
          : new URLSearchParams(body as Record<string, string>),
      signal: AbortSignal.timeout(8000),
      redirect: "error",
    });
    if (!res.ok) throw new AppException("booking_unavailable");
    return res.json();
  };
}
export type Platform = ReturnType<typeof platform>;

const balance = z.object({
  available: z.array(z.object({ amount: z.int(), currency: z.string() })),
});
/** What an account has at once, in cents; below zero, it owes Stripe. */
export const euros = (answer: unknown) =>
  balance.parse(answer).available.find(({ currency }) => currency === "eur")
    ?.amount ?? 0;
