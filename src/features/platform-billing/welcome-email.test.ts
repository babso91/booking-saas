import { existsSync, statSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { welcomeEmail } from "./welcome-email";

describe("« Bienvenue dans Higani »", () => {
  it("is one title for every plan", () => {
    expect(welcomeEmail.subject).toBe("Bienvenue dans Higani");
    expect(welcomeEmail.html).not.toMatch(/Signature|Core/);
  });

  it("only inline styles, no web font: what Gmail and Outlook keep", () => {
    expect(welcomeEmail.html).not.toMatch(/<style|<link|@import|font-face/i);
  });

  it("its animated signature and a real button, filled in by the sender", () => {
    expect(welcomeEmail.html).toContain('src="{{gifUrl}}"');
    expect(welcomeEmail.html).toMatch(
      /<a href="\{\{appUrl\}\}\/app"[^>]*>Ouvrir Higani<\/a>/,
    );
    expect(welcomeEmail.text).toContain("{{appUrl}}/app");
    expect(welcomeEmail.html).toContain(`alt="${welcomeEmail.alt}"`);
  });

  it("the GIF is light enough for a mailbox (under 1 MB)", () => {
    const gif = "public/email/bienvenue-higani.gif";
    expect(existsSync(gif)).toBe(true);
    expect(statSync(gif).size).toBeLessThan(1_000_000);
  });
});
