// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { defaultFinish, type Finish } from "../finish";
import { Crystal, CrystalProvider } from "./crystal";

const moduleId = "@/components/liquid-glass/glass-layer";

afterEach(() => {
  vi.doUnmock(moduleId);
  vi.unstubAllGlobals();
});

function environment(reduced = false) {
  const change = new EventTarget();
  const media = Object.assign(change, { matches: reduced });
  vi.stubGlobal("matchMedia", () => media);
  vi.stubGlobal("WebGL2RenderingContext", class {});
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  return (matches: boolean) => {
    media.matches = matches;
    media.dispatchEvent(new Event("change"));
  };
}

function cards(finish: Finish | null) {
  return (
    <CrystalProvider finish={finish}>
      <section>
        <Crystal />
        Clientes
      </section>
      <section>
        <Crystal />
        Agenda
      </section>
    </CrystalProvider>
  );
}

const layer = {
  default: () => <canvas />,
  glassObserverOptions: () => ({}),
  nearViewport: () => true,
};

it("imports one engine for all surfaces only after Glass and motion are enabled", async () => {
  const reduce = environment();
  const load = vi.fn(() => layer);
  vi.doMock(moduleId, load);
  const view = render(cards(null));
  view.rerender(cards({ ...defaultFinish, quality: "eco" }));
  act(() => reduce(true));
  view.rerender(cards(defaultFinish));
  await act(() => vi.dynamicImportSettled());
  expect(load).not.toHaveBeenCalled();
  await act(async () => {
    reduce(false);
    await vi.dynamicImportSettled();
  });
  expect(load).toHaveBeenCalledTimes(1);
  expect(view.container.querySelectorAll("canvas")).toHaveLength(2);
  act(() => reduce(true));
  expect(view.container.querySelector("canvas")).toBeNull();
});

it.each(["WebGL2RenderingContext", "IntersectionObserver"])(
  "skips the import without %s",
  async (api) => {
    environment();
    vi.stubGlobal(api, undefined);
    const load = vi.fn(() => layer);
    vi.doMock(moduleId, load);
    render(cards(defaultFinish));
    await act(() => vi.dynamicImportSettled());
    expect(load).not.toHaveBeenCalled();
    expect(screen.getByText("Clientes")).toBeTruthy();
  },
);

it("keeps the first frame and ignores a late import after Glass is turned off", async () => {
  environment();
  const pending = Promise.withResolvers<typeof layer>();
  vi.doMock(moduleId, () => pending.promise);
  const view = render(cards(defaultFinish));
  expect(
    view.container.querySelectorAll("[data-crystal-initial]"),
  ).toHaveLength(2);
  view.rerender(cards(null));
  await act(async () => {
    pending.resolve(layer);
    await vi.dynamicImportSettled();
  });
  expect(view.container.querySelector("[data-crystal],canvas")).toBeNull();
  expect(screen.getByText("Clientes")).toBeTruthy();
});

it("keeps the dashboard usable if the WebGL chunk cannot load", async () => {
  environment();
  const load = vi.fn(async () => {
    throw new Error("offline");
  });
  vi.doMock(moduleId, load);
  const view = render(cards(defaultFinish));
  await act(() => vi.dynamicImportSettled());
  expect(load).toHaveBeenCalledOnce();
  expect(view.container.querySelector("[data-crystal],canvas")).toBeNull();
  expect(screen.getByText("Agenda")).toBeTruthy();
});
