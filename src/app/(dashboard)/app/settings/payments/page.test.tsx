import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

let servicesRes: { data: unknown[] | null; error: unknown } = {
  data: [],
  error: null,
};
let settingsRes: { data: { currency?: string | null } | null; error: unknown } =
  {
    data: { currency: "CHF" },
    error: null,
  };
let rpcRes: { data: unknown; error: unknown } = {
  data: { mode: "none" },
  error: null,
};

vi.mock("@/features/auth/data/guards", () => ({
  requireReadyBusiness: vi.fn().mockResolvedValue({
    user: { id: "user-1", email: "pro@higani.test" },
    business: {
      id: "biz-1",
      name: "Atelier Léman",
      slug: "atelier-leman",
      owner_user_id: "user-1",
    },
  }),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: vi.fn().mockResolvedValue({
    from: (table: string) => ({
      select: () => ({
        eq: () =>
          table === "business_settings"
            ? { maybeSingle: async () => settingsRes }
            : {
                eq: () => ({
                  order: async () => servicesRes,
                }),
              },
      }),
    }),
    rpc: async () => rpcRes,
  }),
}));

vi.mock("@/features/dashboard/area-identity", () => ({
  areaIdentityOf: vi.fn().mockReturnValue({
    businessName: "Atelier Léman",
    email: "pro@higani.test",
  }),
}));

vi.mock("@/features/agenda/components/app-shell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => children,
}));

import ClientPaymentsPage from "./page";

describe("ClientPaymentsPage (/app/settings/payments)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    servicesRes = {
      data: [
        {
          id: "11111111-1111-4111-8111-111111111111",
          name: "Soin visage",
          price_cents: 8000,
          duration_minutes: 60,
        },
      ],
      error: null,
    };
    settingsRes = { data: { currency: "CHF" }, error: null };
    rpcRes = {
      data: { mode: "deposit", label: "acompte", unit: "percent", value: 30 },
      error: null,
    };
  });

  it("loads business currency and initial rule without hardcoding EUR", async () => {
    const element = await ClientPaymentsPage();
    const child = (
      element as unknown as {
        props: { children: { props: Record<string, unknown> } };
      }
    ).props.children;

    expect(child.props.servicesLoadError).toBe(false);
    expect(child.props.initialRuleLoadError).toBe(false);
    expect(
      (child.props.services as Array<{ currency: string }>)[0]?.currency,
    ).toBe("CHF");
    expect(child.props.initialRule).toEqual({
      mode: "deposit",
      label: "acompte",
      unit: "percent",
      value: 30,
    });
  });

  it("flags initialRuleLoadError when rule payload is unreadable instead of falling back to none", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    rpcRes = { data: { mode: "corrupted_unknown" }, error: null };

    const element = await ClientPaymentsPage();
    const child = (
      element as unknown as {
        props: { children: { props: Record<string, unknown> } };
      }
    ).props.children;

    expect(child.props.initialRule).toBeNull();
    expect(child.props.initialRuleLoadError).toBe(true);
    errSpy.mockRestore();
  });

  it("flags servicesLoadError when services query fails", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    servicesRes = { data: null, error: { message: "db down" } };

    const element = await ClientPaymentsPage();
    const child = (
      element as unknown as {
        props: { children: { props: Record<string, unknown> } };
      }
    ).props.children;

    expect(child.props.servicesLoadError).toBe(true);
    expect(child.props.services).toEqual([]);
    errSpy.mockRestore();
  });
});
