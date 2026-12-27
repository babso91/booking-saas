import { beforeEach, describe, expect, it, vi } from "vitest";

import { setBookingPolicyAction } from "./actions";

const state = vi.hoisted(() => ({
  role: "owner",
  rpc: vi.fn(),
}));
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
    data: { cancellationLeadMinutes: 0, rescheduleLeadMinutes: 720 },
    error: null,
  });
});

describe("booking policy ownership", () => {
  it("saves both delays for the business of the session", async () => {
    expect(
      await setBookingPolicyAction({
        businessId: BUSINESS,
        cancellationLeadMinutes: 0,
        rescheduleLeadMinutes: 720,
      }),
    ).toMatchObject({ ok: true });
    expect(state.rpc).toHaveBeenCalledWith("set_booking_policy", {
      p_business_id: BUSINESS,
      p_cancellation_lead_minutes: 0,
      p_reschedule_lead_minutes: 720,
    });
  });
  it("refuses a form left open for another salon", async () => {
    expect(
      await setBookingPolicyAction({
        businessId: "22222222-2222-4222-8222-222222222222",
        cancellationLeadMinutes: 0,
        rescheduleLeadMinutes: 720,
      }),
    ).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it("refuses a practitioner before any write", async () => {
    state.role = "practitioner";
    expect(
      await setBookingPolicyAction({
        businessId: BUSINESS,
        cancellationLeadMinutes: 0,
        rescheduleLeadMinutes: 720,
      }),
    ).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(state.rpc).not.toHaveBeenCalled();
  });
});
