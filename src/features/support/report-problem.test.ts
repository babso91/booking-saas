import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { MemoryTransport } from "@/features/notifications/transport/memory";

import {
  allowReport,
  reportProblemSchema,
  sendProblemReport,
} from "./report-problem";

const reporter = {
  userId: "u-1",
  businessId: "b-1",
  businessName: "Nail\r\nLab <b>",
  role: "owner",
  email: "pro@example.test",
};

describe("problem reports (point 213)", () => {
  it("mails the remark with who sent it, escaped, replying to her", async () => {
    const transport = new MemoryTransport();
    await sendProblemReport(
      { transport, from: "Higani <noreply@example.test>" },
      "operator@example.test",
      reporter,
      reportProblemSchema.parse({
        message: "Le bouton <x> ne marche pas",
        where: "/app/agenda",
      }),
      new Date("2026-12-03T10:00:00Z"),
    );
    const mail = transport.sent[0]!;
    expect(mail.to).toBe("operator@example.test");
    expect(mail.replyTo).toBe("pro@example.test");
    expect(mail.subject).toBe("Signalement · Nail Lab <b>");
    expect(mail.text).toContain("Écran : /app/agenda");
    expect(mail.text).toContain("Compte : pro@example.test (u-1)");
    expect(mail.html).toContain("Le bouton &lt;x&gt; ne marche pas");
    expect(mail.html).not.toContain("<b>");
  });

  it("refuses an empty or oversized remark", () => {
    expect(reportProblemSchema.safeParse({ message: "  " }).success).toBe(
      false,
    );
    expect(
      reportProblemSchema.safeParse({ message: "x".repeat(4001) }).success,
    ).toBe(false);
  });

  it("allows 5 reports an hour per account, then again an hour later", () => {
    const t = 1_000_000;
    for (let i = 0; i < 5; i++) expect(allowReport("u-rate", t + i)).toBe(true);
    expect(allowReport("u-rate", t + 10)).toBe(false);
    expect(allowReport("u-other", t + 10)).toBe(true);
    expect(allowReport("u-rate", t + 60 * 60 * 1000 + 5)).toBe(true);
  });
});
