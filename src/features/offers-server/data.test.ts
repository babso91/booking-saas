import { expect, it, vi } from "vitest";

import type { AppSupabaseClient } from "@/lib/supabase/types";

import { createOffer } from "./data";
import type { OfferInput } from "./schemas";

vi.mock("server-only", () => ({}));

const input = { kind: "offer", label: "Calme", percentOff: 20 } as OfferInput;

/** PostgreSQL's answers: the 25th of October lasts 25 hours in Paris. */
function database() {
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => ({
    error: null,
    data:
      name === "business_time"
        ? {
            timezone: "Europe/Paris",
            today: "2026-10-20",
            days: (args.p_dates as string[]).map((date) => ({
              date,
              weekday: 7,
              startsAt: "2026-10-24T22:00:00Z",
              endsAt: "2026-10-25T23:00:00Z",
              openRanges: null,
            })),
            locals: [],
            instants: [],
            offsets: [],
          }
        : { id: "offer", ...(args.p_input as object) },
  }));
  return { rpc, client: { rpc } as unknown as AppSupabaseClient };
}

it("stops an offer when its last day ends, as PostgreSQL says", async () => {
  const { rpc, client } = database();
  const made = await createOffer(client, "b", {
    ...input,
    lastDay: "2026-10-25",
  });
  expect(made.lastDay).toBe("2026-10-25");
  expect(rpc).toHaveBeenLastCalledWith("promotion_create", {
    p_business_id: "b",
    p_input: { ...input, validUntil: "2026-10-25T23:00:00.000Z" },
  });
});

it("refuses a last day already past, and creates nothing", async () => {
  const { rpc, client } = database();
  await expect(
    createOffer(client, "b", { ...input, lastDay: "2026-10-19" }),
  ).rejects.toMatchObject({ code: "validation_error" });
  expect(rpc).toHaveBeenCalledOnce();
});
