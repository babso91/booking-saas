import { expect, it, vi } from "vitest";

import { trialEmail } from "@/features/platform-billing/trial-email";

vi.mock("server-only", () => ({}));

it("says the date in Paris, that nothing was charged, and where to choose a plan", () => {
  const soon = trialEmail("soon", "2027-01-31T23:30:00Z", "https://h.test");
  expect(soon.subject).toBe("Ton essai Higani se termine le 1 février");
  expect(soon.text).toContain("rien n’est prélevé");
  const ended = trialEmail("ended", "2027-01-31T23:30:00Z", "https://h.test");
  expect(ended.text).toContain("rien n’est supprimé");
  for (const mail of [soon, ended]) {
    expect(mail.text).toContain("https://h.test/app/abonnement");
    expect(mail.html).toContain('href="https://h.test/app/abonnement"');
  }
});
