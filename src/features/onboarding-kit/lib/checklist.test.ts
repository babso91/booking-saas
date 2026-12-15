import { describe, expect, it } from "vitest";

import { buildOnboardingChecklist, buildShareTemplates } from "./checklist";

describe("onboarding-kit checklist & share templates", () => {
  it("computes completion percent and remaining minutes accurately", () => {
    const partial = buildOnboardingChecklist({
      activeServicesCount: 3,
      weeklyHoursCount: 5,
      clientsCount: 0,
      sitePublished: true,
      calendarConnected: false,
    });

    expect(partial.completedCount).toBe(3);
    expect(partial.totalCount).toBe(5);
    expect(partial.percent).toBe(60);
    expect(partial.remainingMinutes).toBe(3);

    const complete = buildOnboardingChecklist({
      activeServicesCount: 1,
      weeklyHoursCount: 1,
      clientsCount: 10,
      sitePublished: true,
      calendarConnected: true,
    });
    expect(complete.percent).toBe(100);
    expect(complete.remainingMinutes).toBe(0);
  });

  it("generates ready-to-copy templates containing business name and /b/ link", () => {
    const templates = buildShareTemplates({
      businessName: "Cabinet Sophie Nantes",
      bookingUrl: "https://higani.com/b/cabinet-sophie",
    });

    expect(templates).toHaveLength(4);
    for (const tpl of templates) {
      expect(tpl.body).toContain("https://higani.com/b/cabinet-sophie");
    }
    expect(templates.find((t) => t.id === "whatsapp")?.body).toContain(
      "Cabinet Sophie Nantes",
    );
  });
});
