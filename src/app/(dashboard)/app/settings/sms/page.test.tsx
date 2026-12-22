import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { reminderMessage } from "@/features/sms/worker";

let queryResult: {
  data: { sms_reminders_enabled?: boolean | null } | null;
  error: { code?: string; message?: string } | null;
} = { data: { sms_reminders_enabled: true }, error: null };

vi.mock("@/features/auth/data/guards", () => ({
  requireReadyBusiness: vi.fn().mockResolvedValue({
    user: { id: "user-1", email: "pro@higani.test" },
    business: {
      id: "biz-1",
      name: "Maison Écrin",
      slug: "maison-ecrin",
      owner_user_id: "user-1",
    },
  }),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: vi.fn().mockResolvedValue({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => queryResult,
        }),
      }),
    }),
  }),
}));

vi.mock("@/features/dashboard/area-identity", () => ({
  areaIdentityOf: vi.fn().mockReturnValue({
    businessName: "Maison Écrin",
    email: "pro@higani.test",
  }),
}));

vi.mock("@/features/agenda/components/app-shell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => children,
}));

import SmsSettingsPage from "./page";

describe("SmsSettingsPage (/app/settings/sms)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryResult = { data: { sms_reminders_enabled: true }, error: null };
  });

  it("passes the exact reminderMessage preview from worker.ts and returns unknown on read error", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    queryResult = {
      data: null,
      error: { code: "08006", message: "db unavailable" },
    };

    const element = await SmsSettingsPage();
    const child = (
      element as unknown as {
        props: { children: { props: Record<string, unknown> } };
      }
    ).props.children;

    expect(child.props.smsRemindersStatus).toBe("unknown");
    expect(child.props.previewText).toBe(
      reminderMessage({
        appointmentId: "preview",
        businessId: "biz-1",
        businessName: "Maison Écrin",
        sender: "HIGANI",
        recipient: "+33600000000",
        localStartsAt: "15/12/2026 a 14:00",
      }).content,
    );
    warnSpy.mockRestore();
  });

  it("maps false to paused and true to enabled", async () => {
    queryResult = { data: { sms_reminders_enabled: false }, error: null };
    const pausedEl = await SmsSettingsPage();
    const pausedChild = (
      pausedEl as unknown as {
        props: { children: { props: Record<string, unknown> } };
      }
    ).props.children;
    expect(pausedChild.props.smsRemindersStatus).toBe("paused");

    queryResult = { data: { sms_reminders_enabled: true }, error: null };
    const enabledEl = await SmsSettingsPage();
    const enabledChild = (
      enabledEl as unknown as {
        props: { children: { props: Record<string, unknown> } };
      }
    ).props.children;
    expect(enabledChild.props.smsRemindersStatus).toBe("enabled");
  });
});
