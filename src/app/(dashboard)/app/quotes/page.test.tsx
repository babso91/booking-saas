import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppException } from "@/lib/errors";

const listServicesMock = vi.fn();
const listGroupQuotesMock = vi.fn();
const studioPropsSpy = vi.fn();

vi.mock("@/features/auth/data/guards", () => ({
  requireReadyBusiness: vi.fn().mockResolvedValue({
    user: { id: "user-1", email: "pro@higani.test" },
    business: {
      id: "biz-1",
      name: "Atelier Yasmine",
      slug: "atelier-yasmine",
      owner_user_id: "user-1",
    },
  }),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: vi.fn().mockResolvedValue({}),
}));

vi.mock("@/features/dashboard/area-identity", () => ({
  areaIdentityOf: vi.fn().mockReturnValue({
    businessName: "Atelier Yasmine",
    email: "pro@higani.test",
  }),
}));

vi.mock("@/features/agenda/components/app-shell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => children,
}));

vi.mock("@/features/services/data/services", () => ({
  listServices: (...args: unknown[]) => listServicesMock(...args),
}));

vi.mock("@/features/group-quotes/data", () => ({
  listGroupQuotes: (...args: unknown[]) => listGroupQuotesMock(...args),
}));

vi.mock("@/features/group-quotes/components/group-quotes-studio", () => ({
  GroupQuotesStudio: (props: unknown) => {
    studioPropsSpy(props);
    return null;
  },
}));

import GroupQuotesPage from "./page";

describe("GroupQuotesPage (/app/quotes) error surfacing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("flags quotesLoadError and catalogLoadError when backend calls fail instead of masking as empty", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    listServicesMock.mockRejectedValueOnce(new AppException("internal"));
    listGroupQuotesMock.mockRejectedValueOnce(new AppException("internal"));

    const element = await GroupQuotesPage();
    // Unwrap AppShell -> GroupQuotesStudio element props directly
    const child = (
      element as unknown as {
        props: { children: { props: Record<string, unknown> } };
      }
    ).props.children;

    expect(child.props.catalogLoadError).toBe(true);
    expect(child.props.quotesLoadError).toBe(true);
    expect(child.props.initialQuotes).toEqual([]);
    expect(errSpy).toHaveBeenCalledTimes(2);
    errSpy.mockRestore();
  });

  it("passes loaded active catalog and quotes without error flags on success", async () => {
    listServicesMock.mockResolvedValueOnce([
      {
        id: "svc-1",
        name: "Soin",
        priceCents: 6000,
        durationMinutes: 60,
        active: true,
      },
      {
        id: "svc-2",
        name: "Archivé",
        priceCents: 3000,
        durationMinutes: 30,
        active: false,
      },
    ]);
    listGroupQuotesMock.mockResolvedValueOnce([]);

    const element = await GroupQuotesPage();
    const child = (
      element as unknown as {
        props: { children: { props: Record<string, unknown> } };
      }
    ).props.children;

    expect(child.props.catalogLoadError).toBe(false);
    expect(child.props.quotesLoadError).toBe(false);
    expect(child.props.catalogServices).toHaveLength(1);
  });
});
