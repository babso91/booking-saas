import { beforeEach, describe, expect, it, vi } from "vitest";

import { EmailTransportError } from "@/features/notifications/transport/types";
import type { AppSupabaseClient } from "@/lib/supabase/types";

const send = vi.fn();
vi.mock("@/features/notifications/transport", () => ({
  getEmailTransport: () => ({ transport: { send }, from: "Higani <a@b.test>" }),
}));
vi.mock("@/lib/env/public", () => ({
  getPublicEnv: () => ({ NEXT_PUBLIC_APP_URL: "https://app.test" }),
}));

import { sendQuoteAcceptedEmails } from "./acceptance-email";

const row = {
  quote_id: "q1",
  claimed_at: "2026-12-23T04:00:00.123456+00:00",
  email: "pro@test.test",
  business_name: "Atelier",
  title: "Mariage <b>",
  client_name: "Camille",
  total_cents: 35500,
  currency: "EUR",
};
const rpc = vi.fn(async (name: string, args: object) => {
  void args;
  return { data: name.includes("claim") ? [row] : true, error: null };
});
const service = { rpc } as unknown as AppSupabaseClient;
const settledAs = () =>
  (rpc.mock.calls.at(-1)![1] as { p_sent: boolean }).p_sent;

describe("the email telling the professional a quote was accepted", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("is sent to her with the title and the total, then settled", async () => {
    expect(await sendQuoteAcceptedEmails(service, "q1")).toBe(1);
    const message = send.mock.calls[0]![0];
    expect(message).toMatchObject({
      to: "pro@test.test",
      idempotencyKey: "quote-accepted:q1",
    });
    expect(message.text).toContain("Camille a accepté");
    expect(message.text).toContain("355");
    expect(message.html).toContain("Mariage &lt;b&gt;");
    expect(settledAs()).toBe(true);
  });

  it("is retried only when the provider may accept it later", async () => {
    send.mockRejectedValueOnce(new Error("network"));
    expect(await sendQuoteAcceptedEmails(service, null)).toBe(0);
    expect(settledAs()).toBe(false);
    send.mockRejectedValueOnce(
      new EmailTransportError("rejected", "permanent"),
    );
    expect(await sendQuoteAcceptedEmails(service, null)).toBe(0);
    expect(settledAs()).toBe(true);
  });
});
