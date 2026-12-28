import { existsSync, statSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";

import { sendLoginCode } from "@/features/client-hub/data/login-email";
import { trialEmail } from "@/features/platform-billing/trial-email";
import { welcomeEmail } from "@/features/platform-billing/welcome-email";

import { accountSender, renderHiganiEmail } from "./higani";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env/public", () => ({
  getPublicEnv: () => ({ NEXT_PUBLIC_APP_URL: "https://h.test" }),
}));

const APP = "https://h.test";
const send = vi.fn();
await sendLoginCode(
  { transport: { send }, from: "Higani <reservation@h.test>" } as never,
  { to: "a@b.test", code: "12345678", challengeId: "c" },
);
const login = send.mock.calls[0]![0] as {
  subject: string;
  text: string;
  html: string;
  from: string;
};
const ends = "2027-01-31T12:00:00Z";
const day = (n: number) => Date.parse(ends) - n * 86_400_000;
const mails = [
  welcomeEmail(APP),
  trialEmail("soon", ends, APP, day(2.9)),
  trialEmail("soon", ends, APP, day(1)),
  trialEmail("ended", ends, APP),
  login,
];

describe("Higani's own emails", () => {
  it("every picture exists, is public and light enough for a mailbox", () => {
    for (const { html } of mails) {
      const pictures = [...html.matchAll(/(?:src|srcset)="([^"]+)"/g)];
      expect(pictures.length).toBeGreaterThan(0);
      for (const [, url] of pictures) {
        expect(url!.startsWith(`${APP}/email/`)).toBe(true);
        const file = `public${new URL(url!).pathname}`;
        expect(existsSync(file), file).toBe(true);
        expect(statSync(file).size).toBeLessThan(2_000_000);
      }
      expect(html).not.toMatch(/<link|@import|font-face|undefined/);
    }
  });

  it("the code stays whole, in the subject, the text and the html, never in an address", () => {
    expect(login.subject).toMatch(/^12345678 /);
    expect(login.text).toContain(": 12345678");
    expect(login.html).toContain(">12345678<");
    expect(login.html).not.toMatch(/(?:src|srcset|href)="[^"]*12345678/);
    expect(login.from).toBe("Higani <reservation@h.test>");
  });

  it("only says 3 days when they are left", () => {
    expect(mails[1]!.html).toContain("Plus que 3 jours.");
    expect(mails[2]!.html).not.toMatch(/3 jours|J-3/);
  });

  it("escapes what it is given", () => {
    const html = renderHiganiEmail(
      {
        subject: "<b>",
        preheader: "",
        title: "<i>x</i>",
        lines: ['"<script>'],
        code: "1",
        note: "",
      },
      APP,
    );
    expect(html).not.toMatch(/<b>|<i>|<script>/);
  });

  it("a pro's account emails leave from compte@", () => {
    expect(accountSender("Higani <reservation@h.test>")).toBe(
      "Higani <compte@h.test>",
    );
    expect(accountSender("Dev <dev@h.test>")).toBe("Dev <dev@h.test>");
  });
});
