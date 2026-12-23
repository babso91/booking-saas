import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppException } from "@/lib/errors";

const getPublishedSiteMock = vi.fn();
const eqCalls: Array<{ table: string; col: string; val: unknown }> = [];
let tableResponses: Record<string, { count: number | null; error: unknown }> =
  {};

function makeQuery(table: string) {
  const chain = {
    select: () => chain,
    eq: (col: string, val: unknown) => {
      eqCalls.push({ table, col, val });
      return chain;
    },
    then: (
      resolve: (value: { count: number | null; error: unknown }) => void,
    ) => {
      resolve(tableResponses[table] ?? { count: 0, error: null });
    },
  };
  return chain;
}

vi.mock("@/features/auth/data/guards", () => ({
  requireReadyBusiness: vi.fn().mockResolvedValue({
    user: { id: "user-1", email: "pro@higani.test" },
    business: {
      id: "biz-1",
      name: "Cabinet Sophie",
      slug: "cabinet-sophie",
      owner_user_id: "user-1",
    },
  }),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: vi.fn().mockResolvedValue({
    from: (table: string) => makeQuery(table),
  }),
}));

vi.mock("@/features/dashboard/area-identity", () => ({
  areaIdentityOf: vi.fn().mockReturnValue({
    businessName: "Cabinet Sophie",
    email: "pro@higani.test",
  }),
}));

vi.mock("@/features/agenda/components/app-shell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => children,
}));

vi.mock("@/features/sites/data/sites", () => ({
  getPublishedSite: (...args: unknown[]) => getPublishedSiteMock(...args),
}));

import OnboardingKitPage from "./page";

describe("OnboardingKitPage (/app/onboarding-kit)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    eqCalls.length = 0;
    tableResponses = {
      services: { count: 2, error: null },
      business_hours: { count: 5, error: null },
      clients: { count: 3, error: null },
      calendar_connections: { count: 1, error: null },
    };
  });

  it("filters calendar_connections on status = active and distinguishes site_not_published from outages", async () => {
    getPublishedSiteMock.mockRejectedValueOnce(
      new AppException("site_not_published"),
    );

    const element = await OnboardingKitPage();
    const child = (
      element as unknown as {
        props: { children: { props: { snapshot: Record<string, unknown> } } };
      }
    ).props.children;

    expect(eqCalls).toContainEqual({
      table: "calendar_connections",
      col: "status",
      val: "active",
    });
    expect(child.props.snapshot).toEqual({
      activeServicesCount: 2,
      weeklyHoursCount: 5,
      clientsCount: 3,
      sitePublished: false,
      calendarConnected: true,
    });
  });

  it("returns null (unknown) instead of false/0 when DB reads or getPublishedSite fail with an outage", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    tableResponses.calendar_connections = {
      count: null,
      error: { message: "connection lost" },
    };
    tableResponses.services = {
      count: null,
      error: { message: "timeout" },
    };
    getPublishedSiteMock.mockRejectedValueOnce(new AppException("internal"));

    const element = await OnboardingKitPage();
    const child = (
      element as unknown as {
        props: { children: { props: { snapshot: Record<string, unknown> } } };
      }
    ).props.children;

    expect(child.props.snapshot.sitePublished).toBeNull();
    expect(child.props.snapshot.calendarConnected).toBeNull();
    expect(child.props.snapshot.activeServicesCount).toBeNull();
    expect(child.props.snapshot.weeklyHoursCount).toBe(5);
    errSpy.mockRestore();
  });
});
