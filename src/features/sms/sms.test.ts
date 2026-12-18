import { afterEach, describe, expect, it, vi } from "vitest";

import type { AppSupabaseClient } from "@/lib/supabase/types";

import { brevoSmsTransport, configuredBrevoSmsTransport } from "./brevo";
import { smsSenderSchema, type ReservedReminder } from "./contracts";
import { MemorySmsTransport } from "./transport";
import { reminderMessage, runSmsOutbox } from "./worker";

const reminder = {
  appointmentId: "a47eb49f-7c55-4180-b5c5-c07aab699316",
  businessId: "b5e76ba6-b539-47f3-8343-8dc4759586ee",
  recipient: "+33612345678",
  sender: "STUDIOMILA",
  businessName: "Écrin 🌺 " + "très long ".repeat(20),
  localStartsAt: "04/04/2040 a 10:00",
} satisfies ReservedReminder;

afterEach(() => vi.unstubAllEnvs());

describe("Brevo SMS", () => {
  it("uses the current Brevo endpoint and tags the business", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ messageId: 123 }, { status: 201 }));
    const message = reminderMessage(reminder);
    const signal = AbortSignal.timeout(1_000);

    expect(
      await brevoSmsTransport("fake-key", fetchImpl).send(message, signal),
    ).toEqual({ status: "sent", providerMessageId: "123" });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://api.brevo.com/v3/transactionalSMS/send");
    expect(init).toMatchObject({
      method: "POST",
      headers: { "api-key": "fake-key" },
      redirect: "error",
      signal,
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      ...message,
      recipient: "33612345678",
      type: "transactional",
    });
    expect(message.tag).toBe("biz_" + reminder.businessId);
    expect(message.content).toContain("Ecrin");
    expect(message.content).toMatch(/^[ -~]+$/);
    expect(message.content.length).toBeLessThan(160);
  });

  it.each([
    [400, "rejected"],
    [429, "rejected"],
    [500, "unknown"],
    [408, "unknown"],
  ])(
    "separates rejection from unknown delivery for HTTP %i",
    async (status, outcome) => {
      const fetchImpl = vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response(null, { status }));
      expect(
        await brevoSmsTransport("fake-key", fetchImpl).send(
          reminderMessage(reminder),
          AbortSignal.timeout(1_000),
        ),
      ).toEqual({ status: outcome });
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    },
  );

  it("requires explicit activation, even with a key", () => {
    vi.stubEnv("BREVO_API_KEY", "fake-key");
    vi.stubEnv("SMS_TRANSPORT", "");
    expect(configuredBrevoSmsTransport()).toBeNull();
    vi.stubEnv("SMS_TRANSPORT", "brevo");
    expect(configuredBrevoSmsTransport()).not.toBeNull();
    vi.stubEnv("BREVO_API_KEY", "");
    expect(configuredBrevoSmsTransport()).toBeNull();
  });

  it("validates the Signature sender", () => {
    expect(smsSenderSchema.parse(" StudioMila ")).toBe("StudioMila");
    for (const invalid of ["123", "Studio Mila", "Écrin", "ABCDEFGHIJKL"]) {
      expect(smsSenderSchema.safeParse(invalid).success).toBe(false);
    }
  });
});

describe("SMS worker", () => {
  function fakeAdmin(reservation: ReservedReminder | null) {
    const rpc = vi.fn(async (name: string) => ({
      data:
        name === "sms_next_candidates"
          ? [reminder.appointmentId]
          : name === "sms_reserve_reminder"
            ? reservation
            : true,
      error: null,
    }));
    return { rpc, admin: { rpc } as unknown as AppSupabaseClient };
  }

  it("never calls the transport when SQL refuses the reservation", async () => {
    const { admin, rpc } = fakeAdmin(null);
    const transport = new MemorySmsTransport();

    expect(await runSmsOutbox({ admin, transport })).toMatchObject({
      skipped: 1,
      sent: 0,
    });
    expect(transport.messages).toEqual([]);
    expect(rpc.mock.calls.map(([name]) => name)).toEqual([
      "sms_next_candidates",
      "sms_reserve_reminder",
    ]);
  });

  it("dispatches the single reserved reminder and records acceptance", async () => {
    const { admin, rpc } = fakeAdmin(reminder);
    const transport = new MemorySmsTransport();

    expect(await runSmsOutbox({ admin, transport })).toMatchObject({ sent: 1 });
    expect(transport.messages).toEqual([reminderMessage(reminder)]);
    expect(rpc).toHaveBeenCalledWith("sms_finish_reminder", {
      p_appointment_id: reminder.appointmentId,
      p_outcome: "sent",
      p_provider_message_id: "memory",
    });
  });

  it("records the lost response as unknown without retrying", async () => {
    const { admin, rpc } = fakeAdmin(reminder);
    const send = vi.fn().mockRejectedValue(new Error("network timeout"));

    expect(await runSmsOutbox({ admin, transport: { send } })).toMatchObject({
      unknown: 1,
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith(
      "sms_finish_reminder",
      expect.objectContaining({ p_outcome: "unknown" }),
    );
  });
});
