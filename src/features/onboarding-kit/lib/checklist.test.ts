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
    expect(partial.unknownCount).toBe(0);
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

  it("marks failed reads as unknown instead of todo and excludes them from remainingMinutes", () => {
    const degraded = buildOnboardingChecklist({
      activeServicesCount: 2,
      weeklyHoursCount: null,
      clientsCount: 0,
      sitePublished: null,
      calendarConnected: null,
    });

    expect(degraded.completedCount).toBe(1);
    expect(degraded.unknownCount).toBe(3);
    expect(degraded.knownCount).toBe(2);
    expect(degraded.remainingMinutes).toBe(2);
    expect(degraded.steps.find((s) => s.id === "site")?.status).toBe("unknown");
    expect(degraded.steps.find((s) => s.id === "calendar")?.status).toBe(
      "unknown",
    );
    expect(degraded.steps.find((s) => s.id === "hours")?.status).toBe(
      "unknown",
    );
  });

  it("generates ready-to-copy templates using tutoiement in titles and business /b/ link", () => {
    const templates = buildShareTemplates({
      businessName: "Cabinet Sophie Nantes",
      bookingUrl: "https://higani.com/b/cabinet-sophie",
      clientsWord: "clientes",
    });

    expect(templates).toHaveLength(4);
    for (const tpl of templates) {
      expect(tpl.body).toContain("https://higani.com/b/cabinet-sophie");
    }
    const whatsapp = templates.find((t) => t.id === "whatsapp");
    expect(whatsapp?.title).toBe("Annonce à tes clientes habituelles");
    expect(whatsapp?.body).toContain("Cabinet Sophie Nantes");
  });
});
