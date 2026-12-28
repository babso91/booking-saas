// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

type Options = Record<string, (value?: string) => unknown>;

const widget = { render: vi.fn(), remove: vi.fn() };
const scripts = () => document.head.querySelectorAll("script");

/** A fresh module each time: it remembers the script it loaded. */
async function mount() {
  const { useHumanCheck } = await import("./human-check");
  let prove!: () => Promise<string | undefined>;
  function Form({ shown = true }: { shown?: boolean }) {
    const human = useHumanCheck();
    prove = human.prove;
    return shown ? <form>{human.field}</form> : null;
  }
  const view = render(<Form />);
  return {
    prove: () => prove(),
    leave: () => view.rerender(<Form shown={false} />),
  };
}
function loaded() {
  vi.stubGlobal("turnstile", widget);
  act(() => void scripts()[0]!.dispatchEvent(new Event("load")));
}
const options = () => widget.render.mock.lastCall![1] as Options;

beforeEach(() => {
  vi.resetModules();
  widget.render.mockReset().mockReturnValue("w1");
  widget.remove.mockReset();
  vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site-key");
});
afterEach(() => {
  cleanup();
  document.head.replaceChildren();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("loads and asks nothing without a site key", async () => {
  vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "");
  const { prove } = await mount();
  expect(await prove()).toBeUndefined();
  expect(scripts()).toHaveLength(0);
});

it("gives a new token for each request", async () => {
  const { prove } = await mount();
  loaded();
  for (const token of ["first", "second"]) {
    const proof = prove();
    await vi.waitFor(() => expect(widget.render).toHaveBeenCalled());
    options().callback!(token);
    expect(await proof).toBe(token);
    widget.render.mockClear();
  }
  await vi.waitFor(() => expect(widget.remove).toHaveBeenCalledTimes(2));
});

it.each(["error-callback", "timeout-callback", "unsupported-callback"])(
  "never leaves the form waiting (%s)",
  async (failure) => {
    const { prove } = await mount();
    loaded();
    const proof = prove();
    await vi.waitFor(() => expect(widget.render).toHaveBeenCalled());
    options()[failure]!();
    expect(await proof).toBeUndefined();
  },
);

it("lets go when the form leaves the page", async () => {
  const { prove, leave } = await mount();
  loaded();
  const proof = prove();
  await vi.waitFor(() => expect(widget.render).toHaveBeenCalled());
  leave();
  expect(await proof).toBeUndefined();
});

it("tries again after Cloudflare was blocked", async () => {
  const { prove } = await mount();
  scripts()[0]!.dispatchEvent(new Event("error"));
  await Promise.resolve();
  expect(scripts()).toHaveLength(0);
  const proof = prove();
  loaded();
  await vi.waitFor(() => expect(widget.render).toHaveBeenCalled());
  options().callback!("token");
  expect(await proof).toBe("token");
});
