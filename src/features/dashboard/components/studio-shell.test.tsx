// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { AppShell } from "@/features/agenda/components/app-shell";
import { SAMPLE_IDENTITY } from "@/features/dashboard/fixtures/sample-identity";
import { defaultAppearance } from "@/features/appearance/appearance";
import { AppearanceProvider } from "@/features/appearance/components/appearance-provider";

import { initialsOf } from "../sections";

vi.mock(
  "next/navigation",
  async () =>
    (await import("../../../../tests/support/next-router")).nextNavigationMock,
);
vi.mock("@/features/auth/actions/auth", () => ({ signOutAction: vi.fn() }));

const business = { name: "Atelier Maëlys", slug: "atelier-maelys" };

function renderIn(style: "classique" | "studio", current?: "today" | "hours") {
  return render(
    <AppearanceProvider initial={{ ...defaultAppearance, style }}>
      <AppShell
        identity={SAMPLE_IDENTITY}
        business={business}
        current={current}
      >
        <p>contenu</p>
      </AppShell>
    </AppearanceProvider>,
  );
}

describe("the frame follows her style", () => {
  it("Classique: both navigation bars open her day", () => {
    renderIn("classique");
    expect(screen.getByRole("button", { name: "Compte" })).toBeTruthy();
    const links = screen.getAllByRole("link", { name: "Aujourd’hui" });
    expect(links).toHaveLength(2);
    for (const link of links)
      expect(link.getAttribute("href")).toBe("/app/today");
  });

  it("Studio: the same rooms in a dock, today first, the current one marked", () => {
    renderIn("studio", "today");
    const dock = within(
      screen.getByRole("navigation", { name: "Navigation principale" }),
    );
    const today = dock.getByRole("link", { name: "Aujourd’hui" });
    expect(today.getAttribute("href")).toBe("/app/today");
    expect(today.getAttribute("aria-current")).toBe("page");
    expect(
      dock.getByRole("link", { name: "Agenda" }).getAttribute("href"),
    ).toBe("/app");
    expect(
      dock.getByRole("link", { name: "Clients" }).getAttribute("aria-current"),
    ).toBeNull();
    expect(screen.getByText("contenu")).toBeTruthy();
  });

  it("Studio: everything else in one sheet, from her monogram or « Plus »", async () => {
    const user = userEvent.setup();
    renderIn("studio", "hours");
    const monogram = screen.getByRole("button", {
      name: "AM, Atelier Maëlys : réglages et compte",
    });
    expect(monogram.textContent).toBe("AM");
    // She is in a room of the sheet: the monogram says so.
    expect(monogram.getAttribute("aria-current")).toBe("page");

    await user.click(screen.getByRole("button", { name: "Plus" }));
    const sheet = within(screen.getByRole("dialog"));
    expect(
      sheet
        .getByRole("link", { name: /Horaires/ })
        .getAttribute("aria-current"),
    ).toBe("page");
    expect(
      sheet.getByRole("link", { name: /Apparence/ }).getAttribute("href"),
    ).toBe("/app/settings/appearance");
    expect(sheet.getByText(/\/b\/atelier-maelys/)).toBeTruthy();
    expect(sheet.getByRole("button", { name: /Se déconnecter/ })).toBeTruthy();
  });
});

describe("every room is reachable, on a phone as on a computer", () => {
  // The dock shows some rooms only from md (768 px): "hidden md:flex";
  // the sheet shows some only below it: "md:hidden". jsdom applies no CSS,
  // so what each width shows is read from those classes.
  const visible = (element: Element, wide: boolean) => {
    const classes = element.className.split(/\s+/);
    return wide ? !classes.includes("md:hidden") : !classes.includes("hidden");
  };

  it.each([false, true])("wide = %s", async (wide) => {
    const user = userEvent.setup();
    renderIn("studio", "today");
    const dock = screen.getByRole("navigation", {
      name: "Navigation principale",
    });
    const reachable = new Set(
      within(dock)
        .getAllByRole("link")
        .filter((link) => visible(link, wide))
        .map((link) => link.getAttribute("href")),
    );
    await user.click(
      screen.getByRole("button", {
        name: "AM, Atelier Maëlys : réglages et compte",
      }),
    );
    within(screen.getByRole("dialog"))
      .getAllByRole("link")
      .filter((link) => visible(link, wide))
      .forEach((link) => reachable.add(link.getAttribute("href")));
    expect([...reachable].sort()).toEqual(
      [
        "/app",
        "/app/abonnement",
        "/app/autofill",
        "/app/clients",
        "/app/forms",
        "/app/loyalty",
        "/app/money",
        "/app/offers",
        "/app/requests",
        "/app/services",
        "/app/site",
        "/app/settings/appearance",
        "/app/settings/calendar",
        "/app/settings/emails",
        "/app/settings/hours",
        "/app/settings/payments",
        "/app/settings/travel",
        "/app/today",
        "/b/atelier-maelys",
      ].sort(),
    );
  });
});

describe("initialsOf", () => {
  it.each([
    ["Atelier Maëlys", "AM"],
    ["Studio Mila", "SM"],
    ["Inès", "IN"],
    ["l’Atelier de Jade", "LA"],
    ["  ", "·"],
    ["Éclat — Paris", "ÉP"],
  ])("%s → %s", (name, initials) => {
    expect(initialsOf(name)).toBe(initials);
  });
});

describe("the monogram (WCAG 2.5.3): what she sees is in what she can say", () => {
  it.each([
    ["Ly", "LY"],
    ["Atelier Maëlys", "AM"],
    ["Institut de beauté Marie-Alexandrine de la Tour d’Auvergne", "ID"],
  ])("%s", (name, initials) => {
    render(
      <AppearanceProvider initial={{ ...defaultAppearance, style: "studio" }}>
        <AppShell identity={SAMPLE_IDENTITY} business={{ name, slug: "x" }}>
          <p>contenu</p>
        </AppShell>
      </AppearanceProvider>,
    );
    expect(initialsOf(name)).toBe(initials);
    const monogram = screen.getByRole("button", {
      name: `${initials}, ${name} : réglages et compte`,
    });
    expect(monogram.textContent).toBe(initials);
  });
});
