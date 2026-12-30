// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import {
  FinishProvider,
  useFinish,
} from "@/features/appearance/components/finish-provider";
import { defaultFinish, type Finish } from "@/features/appearance/finish";

import { NavigationOwner, NavigationSession } from "../room-navigation";
import type { DashboardSection } from "../sections";
import { NavigationTabs } from "./navigation-tabs";

const link = vi.hoisted(() => ({ pending: "" }));
vi.mock(
  "next/navigation",
  async () =>
    (await import("../../../../tests/support/next-router")).nextNavigationMock,
);
vi.mock("next/link", async () => {
  const { createContext, createElement, useContext } = await import("react");
  const Href = createContext("");
  return {
    default: ({ href, ...props }: { href: string }) =>
      createElement(
        Href,
        { value: href },
        createElement("a", { href, ...props }),
      ),
    useLinkStatus: () => ({ pending: useContext(Href) === link.pending }),
  };
});
vi.mock("@/features/auth/actions/auth", () => ({ signOutAction: vi.fn() }));

function Choose() {
  const { change } = useFinish();
  return <button onClick={() => change({ tabs: "rise" })}>Vague</button>;
}
const business = { name: "Atelier", slug: "atelier" };
// As in the app: the session stays, each page brings its own bar.
const page = (current: DashboardSection, tabs: Finish["tabs"] = "orbit") => (
  <FinishProvider membershipId="m1" initial={{ ...defaultFinish, tabs }}>
    <NavigationSession owner="o">
      <NavigationOwner key={current} value="o">
        <NavigationTabs current={current} business={business} />
        <Choose />
      </NavigationOwner>
    </NavigationSession>
  </FinishProvider>
);
const bar = () => document.querySelector<HTMLElement>(".format-tabs")!;
const center = () => bar().style.getPropertyValue("--tab-center");

afterEach(() => {
  link.pending = "";
  vi.restoreAllMocks();
});

it("starts a new page's bar where the last one left its marker", () => {
  const { rerender } = render(page("today"));
  const before = bar();
  expect(center()).toBe("10%");

  const seen: string[] = [];
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) => {
    if (element === bar()) seen.push(center());
    return real(element, pseudo);
  });
  rerender(page("clients"));

  expect(bar()).not.toBe(before);
  expect(seen[0]).toBe("10%");
  expect(center()).toBe("50%");
});

it("sends the marker on the tap, before the page is there", () => {
  const { rerender } = render(page("today"));
  link.pending = "/app/services";
  act(() => rerender(page("today")));

  expect(center()).toBe("70%");
  expect(
    screen
      .getByRole("link", { name: "Aujourd’hui" })
      .getAttribute("aria-current"),
  ).toBe("page");
});

it("leaves from where the marker is seen when tapped again on its way", () => {
  const { rerender } = render(page("today"));
  const real = window.getComputedStyle.bind(window);
  const spy = vi
    .spyOn(window, "getComputedStyle")
    .mockImplementation((element, pseudo) => {
      const style = real(element, pseudo);
      if (element === bar())
        vi.spyOn(style, "getPropertyValue").mockReturnValue("34%");
      return style;
    });
  link.pending = "/app/services";
  act(() => rerender(page("today")));
  spy.mockRestore();

  const seen: string[] = [];
  vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) => {
    if (element === bar()) seen.push(center());
    return real(element, pseudo);
  });
  link.pending = "";
  rerender(page("services"));
  expect(seen[0]).toBe("34%");
  expect(center()).toBe("70%");
});

it("puts a bar just chosen on the page she is on", () => {
  const { rerender } = render(page("today", "original"));
  rerender(page("appearance", "original"));
  act(() => screen.getByRole("button", { name: "Vague" }).click());

  expect(center()).toBe("90%");
});
