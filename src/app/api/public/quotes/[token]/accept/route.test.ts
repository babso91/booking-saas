import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppException } from "@/lib/errors";
import type { GroupQuoteDto } from "@/features/group-quotes/model";

const trustedClientIpMock = vi.fn();
const acceptPublicGroupQuoteMock = vi.fn();
const kickMock = vi.fn();

vi.mock("@/lib/client-identity", () => ({
  trustedClientIp: (...args: unknown[]) => trustedClientIpMock(...args),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => ({}),
}));

vi.mock("@/features/group-quotes/data", () => ({
  acceptPublicGroupQuote: (...args: unknown[]) =>
    acceptPublicGroupQuoteMock(...args),
}));

vi.mock("@/features/group-quotes/acceptance-email", () => ({
  kickQuoteAcceptedEmail: (...args: unknown[]) => kickMock(...args),
}));

import { POST } from "./route";

const acceptedQuote: GroupQuoteDto = {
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

function makeContext(token: string) {
  return {
    params: Promise.resolve({ token }),
  } as RouteContext<"/api/public/quotes/[token]/accept">;
}

describe("POST /api/public/quotes/[token]/accept", () => {
  const token = "a".repeat(64);

  beforeEach(() => {
    vi.clearAllMocks();
    trustedClientIpMock.mockReturnValue("203.0.113.10");
  });

  it("blocks cross-origin POST requests with 403 forbidden", async () => {
    const req = new NextRequest(
      `https://app.higani.com/api/public/quotes/${token}/accept`,
      {
        method: "POST",
        headers: {
          host: "app.higani.com",
          origin: "https://evil.example",
        },
      },
    );

    const res = await POST(req, makeContext(token));
    expect(res.status).toBe(403);
    expect(acceptPublicGroupQuoteMock).not.toHaveBeenCalled();
  });

  it("forwards trustedClientIp and returns jsonOk envelope on acceptance", async () => {
    acceptPublicGroupQuoteMock.mockResolvedValueOnce(acceptedQuote);
    const req = new NextRequest(
      `https://app.higani.com/api/public/quotes/${token}/accept`,
      {
        method: "POST",
        headers: {
          host: "app.higani.com",
          origin: "https://app.higani.com",
        },
      },
    );

    const res = await POST(req, makeContext(token));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data?: GroupQuoteDto };
    expect(body.data).toEqual(acceptedQuote);
    expect(acceptPublicGroupQuoteMock).toHaveBeenCalledWith(
      expect.anything(),
      token,
      "203.0.113.10",
    );
    expect(kickMock).toHaveBeenCalledWith(expect.anything(), acceptedQuote.id);
  });

  it("maps rate_limited and quote_expired exceptions to proper HTTP statuses", async () => {
    acceptPublicGroupQuoteMock.mockRejectedValueOnce(
      new AppException("rate_limited"),
    );
    const req1 = new NextRequest(
      `https://app.higani.com/api/public/quotes/${token}/accept`,
      { method: "POST", headers: { host: "app.higani.com" } },
    );
    const res1 = await POST(req1, makeContext(token));
    expect(res1.status).toBe(429);

    acceptPublicGroupQuoteMock.mockRejectedValueOnce(
      new AppException("quote_expired"),
    );
    const req2 = new NextRequest(
      `https://app.higani.com/api/public/quotes/${token}/accept`,
      { method: "POST", headers: { host: "app.higani.com" } },
    );
    const res2 = await POST(req2, makeContext(token));
    expect(res2.status).toBe(409);
    expect(kickMock).not.toHaveBeenCalled();
  });
});
