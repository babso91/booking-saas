import { describe, expect, it, vi } from "vitest";

import { AppException } from "@/lib/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";

import { acceptPublicGroupQuote, getPublicGroupQuote } from "./data";
import type { GroupQuoteDto } from "./model";

const sampleQuote: GroupQuoteDto = {
  id: "33333333-3333-4333-8333-333333333333",
  businessName: "Atelier Yasmine",
  businessSlug: "atelier-yasmine",
  status: "accepted",
  issuedAt: "2026-12-16T10:00:00Z",
  expiresAt: "2026-12-30T10:00:00Z",
  acceptedAt: "2026-12-17T10:00:00Z",
  revokedAt: null,
  draft: {
    title: "Devis — Maquillage mariée",
    clientName: "Camille",
    eventDate: "2027-06-12",
    locationNote: "En studio",
    lines: [
      {
        id: "l1",
        label: "Maquillage mariée",
        quantity: 1,
        unitPriceCents: 16000,
        unitDurationMinutes: 90,
      },
    ],
    discountPercent: 0,
    depositMode: "deposit",
    depositPercent: 30,
    validDays: 14,
    currency: "EUR",
    notes: "",
  },
  totals: {
    subtotalCents: 16000,
    discountCents: 0,
    totalCents: 16000,
    depositCents: 4800,
    remainingCents: 11200,
    totalDurationMinutes: 90,
  },
};

function makeClient(rpcImpl: ReturnType<typeof vi.fn>): AppSupabaseClient {
  return { rpc: rpcImpl } as unknown as AppSupabaseClient;
}

describe("group-quotes data layer", () => {
  const validToken = "a".repeat(64);

  it("rejects malformed tokens with not_found without calling RPC", async () => {
    const rpc = vi.fn();
    await expect(
      getPublicGroupQuote(makeClient(rpc), "not-a-hex-token"),
    ).rejects.toMatchObject({ code: "not_found" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("maps structured refusal envelopes from accept_group_quote to AppException", async () => {
    for (const code of [
      "not_found",
      "quote_expired",
      "invalid_status_transition",
      "rate_limited",
    ] as const) {
      const rpc = vi.fn().mockResolvedValue({
        data: { ok: false, error: code },
        error: null,
      });
      await expect(
        acceptPublicGroupQuote(makeClient(rpc), validToken, "203.0.113.42"),
      ).rejects.toSatisfy(
        (err: unknown) => err instanceof AppException && err.code === code,
      );
      expect(rpc).toHaveBeenCalledWith(
        "accept_group_quote",
        expect.objectContaining({ p_client_ip: "203.0.113.42" }),
      );
    }
  });

  it("unwraps { ok: true, quote } envelope from accept_group_quote", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { ok: true, quote: sampleQuote },
      error: null,
    });
    const quote = await acceptPublicGroupQuote(
      makeClient(rpc),
      validToken,
      "2001:db8::1",
    );
    expect(quote).toEqual(sampleQuote);
    expect(rpc).toHaveBeenCalledWith(
      "accept_group_quote",
      expect.objectContaining({ p_client_ip: "2001:db8::1" }),
    );
  });

  it("preserves real backend errors instead of turning them into not_found", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { code: "08006", message: "connection failure" },
    });
    await expect(
      getPublicGroupQuote(makeClient(rpc), validToken),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof AppException && err.code === "internal",
    );
  });
});
