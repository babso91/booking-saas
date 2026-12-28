import { describe, expect, it } from "vitest";

import { welcomeEmail } from "./welcome-email";

const mail = welcomeEmail("https://h.test");

describe("« Bienvenue dans Higani »", () => {
  it("is one title for every plan", () => {
    expect(mail.subject).toBe("Bienvenue dans Higani");
    expect(mail.html).not.toMatch(/Signature|Core/);
  });

  it("a real button to the space, in the text as well", () => {
    expect(mail.html).toMatch(
      /<a href="https:\/\/h\.test\/app"[^>]*>Ouvrir Higani<\/a>/,
    );
    expect(mail.text).toContain("https://h.test/app");
  });
});
