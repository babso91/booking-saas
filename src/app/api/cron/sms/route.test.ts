import { afterEach, describe, expect, it, vi } from "vitest";

import { GET, POST } from "./route";

const SECRET = "s".repeat(40);

function request(authorization?: string) {
  return new Request("http://localhost/api/cron/sms", {
    headers: authorization ? { authorization } : {},
  });
}

afterEach(() => vi.unstubAllEnvs());

describe("/api/cron/sms", () => {
  it("requires the exact cron secret before reading worker configuration", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    vi.stubEnv("SMS_TRANSPORT", "brevo");
    vi.stubEnv("BREVO_API_KEY", "fake-key");
    for (const header of [undefined, "Bearer wrong", SECRET]) {
      expect((await GET(request(header))).status).toBe(401);
    }
  });

  it("does not claim anything when the transport is disabled", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    vi.stubEnv("SMS_TRANSPORT", "");
    const response = await POST(request("Bearer " + SECRET));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      data: { skipped: "not_configured" },
    });
  });
});
