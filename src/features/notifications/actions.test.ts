import { beforeEach, describe, expect, it, vi } from "vitest";

import { setReminderChannelAction } from "./actions";

const state = vi.hoisted(() => ({ role: "owner", rpc: vi.fn() }));
const BUSINESS = "11111111-1111-4111-8111-111111111111";
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({ rpc: state.rpc }),
}));
vi.mock("@/features/businesses/data/business-context", () => ({
  getBusinessContext: async () => ({ businessId: BUSINESS, role: state.role }),
}));

beforeEach(() => {
  state.role = "owner";
  state.rpc.mockReset().mockResolvedValue({
    data: { emailRemindersEnabled: true, smsRemindersEnabled: false },
    error: null,
  });
});

describe("reminder channels", () => {
  it.each([
    ["email", { p_email: false }],
    ["sms", { p_sms: false }],
  ])("sends only the %s channel", async (channel, sent) => {
    expect(
      await setReminderChannelAction({
        businessId: BUSINESS,
        channel,
        enabled: false,
      }),
    ).toMatchObject({ ok: true });
    expect(state.rpc).toHaveBeenCalledWith("set_reminder_settings", {
      p_business_id: BUSINESS,
      ...sent,
    });
  });

  it("refuses another salon's form, and a practitioner, before any write", async () => {
    const input = { businessId: BUSINESS, channel: "sms", enabled: false };
    expect(
      await setReminderChannelAction({
        ...input,
        businessId: "22222222-2222-4222-8222-222222222222",
      }),
    ).toMatchObject({ ok: false, error: { code: "forbidden" } });
    state.role = "practitioner";
    expect(await setReminderChannelAction(input)).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
    expect(state.rpc).not.toHaveBeenCalled();
  });
});
