import { afterEach, describe, expect, it, vi } from "vitest";

const send = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@/features/notifications/transport", () => ({
  getEmailTransport: () => ({
    transport: { name: "memory", send },
    from: "Higani <no-reply@higani.com>",
  }),
}));

const { alertToReconcile } = await import("./alert");

describe("alertToReconcile", () => {
  afterEach(() => {
    send.mockReset();
    vi.unstubAllEnvs();
  });

  it("mails the ids to the problem-report address", async () => {
    vi.stubEnv("PROBLEM_REPORT_TO", "ops@example.com");
    send.mockResolvedValue({ providerMessageId: null });
    expect(await alertToReconcile("Décalé <b>", ["biz-1"])).toBe(true);
    const [mail] = send.mock.calls[0]!;
    expect(mail).toMatchObject({
      to: "ops@example.com",
      subject: "Higani · paiement à rapprocher",
    });
    expect(mail.text).toContain("biz-1");
    expect(mail.html).not.toContain("<b>");
  });

  it("does nothing without an address, and never throws", async () => {
    vi.stubEnv("PROBLEM_REPORT_TO", "");
    expect(await alertToReconcile("x")).toBe(false);
    expect(send).not.toHaveBeenCalled();
    vi.stubEnv("PROBLEM_REPORT_TO", "ops@example.com");
    send.mockRejectedValue(new Error("down"));
    expect(await alertToReconcile("x")).toBe(false);
  });
});
