import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppException } from "@/lib/errors";

const listPackagesMock = vi.fn();
const serviceProcessingMock = vi.fn();
let tableResponses: Record<
  string,
  { data: unknown[] | null; count?: number | null; error: unknown }
> = {};

function makeQuery(table: string) {
  const chain = {
    select: () => chain,
    eq: () => chain,
    is: () => chain,
    order: () => chain,
    limit: () => chain,
    then: (
      resolve: (value: {
        data: unknown[] | null;
        count?: number | null;
        error: unknown;
      }) => void,
    ) => {
      resolve(tableResponses[table] ?? { data: [], count: 0, error: null });
    },
  };
  return chain;
}

vi.mock("@/features/auth/data/guards", () => ({
  requireReadyBusiness: vi.fn().mockResolvedValue({
    user: { id: "user-1", email: "pro@higani.test" },
    business: {
      id: "biz-1",
      name: "Atelier Sophie",
      slug: "atelier-sophie",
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
    businessName: "Atelier Sophie",
    email: "pro@higani.test",
  }),
}));

vi.mock("@/features/agenda/components/app-shell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => children,
}));

vi.mock("@/features/packages", () => ({
  listPackages: (...args: unknown[]) => listPackagesMock(...args),
}));

vi.mock("@/features/availability/processing", () => ({
  serviceProcessing: (...args: unknown[]) => serviceProcessingMock(...args),
}));

import PackagesPage from "./page";

describe("PackagesPage (/app/packages)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tableResponses = {
      clients: {
        data: [{ id: "client-1", first_name: "Camille", last_name: "D." }],
        count: 1,
        error: null,
      },
      services: {
        data: [{ id: "svc-1", name: "Balayage", duration_minutes: 150 }],
        error: null,
      },
    };
  });

  it("loads initial packages and saved processing config on SSR", async () => {
    listPackagesMock.mockResolvedValueOnce([
      {
        id: "pkg-1",
        serviceId: "svc-1",
        sessions: 10,
        title: "Carnet 10",
        remaining: 7,
      },
    ]);
    serviceProcessingMock.mockResolvedValueOnce({
      enabled: true,
      applicationMin: 30,
      processingMin: 60,
      finishMin: 60,
    });

    const element = await PackagesPage();
    const child = (
      element as unknown as {
        props: { children: { props: Record<string, unknown> } };
      }
    ).props.children;

    expect(listPackagesMock).toHaveBeenCalledWith(
      expect.anything(),
      "biz-1",
      "client-1",
    );
    expect(serviceProcessingMock).toHaveBeenCalledWith(
      expect.anything(),
      "biz-1",
      "svc-1",
    );
    expect(child.props.initialPackages).toHaveLength(1);
    expect(child.props.initialProcessing).toEqual({
      enabled: true,
      applicationMin: 30,
      processingMin: 60,
      finishMin: 60,
    });
    expect(child.props.packagesLoadError).toBe(false);
    expect(child.props.processingLoadError).toBe(false);
  });

  it("flags read failures explicitly instead of silently returning empty lists", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    tableResponses.clients = {
      data: null,
      count: null,
      error: { message: "db down" },
    };
    serviceProcessingMock.mockRejectedValueOnce(new AppException("internal"));

    const element = await PackagesPage();
    const child = (
      element as unknown as {
        props: { children: { props: Record<string, unknown> } };
      }
    ).props.children;

    expect(child.props.clientsLoadError).toBe(true);
    expect(child.props.processingLoadError).toBe(true);
    errSpy.mockRestore();
  });
});
