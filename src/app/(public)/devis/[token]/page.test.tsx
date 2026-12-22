import { describe, expect, it, vi } from "vitest";

import { AppException } from "@/lib/errors";

const notFoundMock = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
const getPublicGroupQuoteMock = vi.fn();

vi.mock("next/navigation", () => ({
  notFound: () => notFoundMock(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => ({}),
}));

vi.mock("@/features/group-quotes/data", () => ({
  getPublicGroupQuote: (...args: unknown[]) => getPublicGroupQuoteMock(...args),
}));

import PublicQuotePage from "./page";

describe("PublicQuotePage (/devis/[token]) error handling", () => {
  it("calls notFound() only when the quote is genuinely not_found", async () => {
    notFoundMock.mockClear();
    getPublicGroupQuoteMock.mockRejectedValueOnce(
      new AppException("not_found"),
    );

    await expect(
      PublicQuotePage({ params: Promise.resolve({ token: "a".repeat(64) }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFoundMock).toHaveBeenCalledTimes(1);
  });

  it("rethrows backend outages instead of disguising them as not_found", async () => {
    notFoundMock.mockClear();
    const outage = new AppException("internal");
    getPublicGroupQuoteMock.mockRejectedValueOnce(outage);

    await expect(
      PublicQuotePage({ params: Promise.resolve({ token: "a".repeat(64) }) }),
    ).rejects.toBe(outage);
    expect(notFoundMock).not.toHaveBeenCalled();
  });
});
