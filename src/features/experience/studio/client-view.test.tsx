// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { showcaseOf } from "../catalog/model";
import { renderConfigOf } from "../engine/from-site";
import { sampleCatalog, sampleSite } from "../fixtures/sample-sites";
import { ClientView } from "./client-view";
import { FRAME_ESCAPE, FRAME_READY, FRAME_SHOW } from "./client-view-protocol";

// Higani points 122, 123: her page as her clients see it, phone or computer.

globalThis.ResizeObserver = class {
  observe() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const config = renderConfigOf(sampleSite("mila"));
const catalog = showcaseOf(sampleCatalog);

function renderView(onClose = vi.fn()) {
  render(
    <ClientView
      config={config}
      catalog={catalog}
      hours={null}
      reviews={null}
      what="Ton brouillon"
      onClose={onClose}
    />,
  );
  const frame = screen.getByTitle(/Ta page, sur/) as HTMLIFrameElement;
  const post = vi.spyOn(frame.contentWindow!, "postMessage");
  return { frame, post, onClose };
}

describe("ClientView", () => {
  it("opens on a phone's real width; a computer's on demand", () => {
    const { frame } = renderView();
    expect(frame.getAttribute("src")).toBe("/app/site/apercu");
    expect(frame.style.width).toBe("390px");
    expect(
      screen
        .getByRole("button", { name: "Téléphone" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Ordinateur" }));
    expect(frame.style.width).toBe("1280px");
    expect(screen.getByText(/rien n’est réservé/)).toBeTruthy();
  });

  it("answers its own frame only, with what the studio shows", () => {
    const { frame, post } = renderView();
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: FRAME_READY },
          origin: "https://ailleurs.example",
          source: frame.contentWindow,
        }),
      );
    });
    expect(post).not.toHaveBeenCalled();
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: FRAME_READY },
          origin: window.location.origin,
          source: frame.contentWindow,
        }),
      );
    });
    expect(post).toHaveBeenCalledWith(
      expect.objectContaining({ type: FRAME_SHOW, config, catalog }),
      window.location.origin,
    );
  });

  it("Escape here or inside her page, or « Fermer », closes it, once", async () => {
    let view = renderView();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
    await waitFor(() => expect(view.onClose).toHaveBeenCalledTimes(1));
    cleanup();
    view = renderView();
    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
    await waitFor(() => expect(view.onClose).toHaveBeenCalledTimes(1));
    cleanup();
    view = renderView();
    const { frame, onClose } = view;
    act(() => {
      // Not from her page: ignored.
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: FRAME_ESCAPE },
          origin: window.location.origin,
          source: window,
        }),
      );
    });
    expect(onClose).not.toHaveBeenCalled();
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: FRAME_ESCAPE },
          origin: window.location.origin,
          source: frame.contentWindow,
        }),
      );
    });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("the phone's Back closes it; closed here, its history entry goes too", async () => {
    const push = vi.spyOn(window.history, "pushState");
    let view = renderView();
    expect(push).toHaveBeenCalledTimes(1);
    push.mockRestore();
    expect(window.history.state?.higaniSimulation).toBeTruthy();
    act(() => {
      window.history.replaceState(null, "");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(view.onClose).toHaveBeenCalledTimes(1);
    cleanup();
    const go = vi.spyOn(window.history, "go");
    view = renderView();
    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
    expect(go).toHaveBeenCalledWith(-1);
    await waitFor(() => expect(view.onClose).toHaveBeenCalledTimes(1));
    go.mockRestore();
  });

  it("closed after her booking inside added its own entry, Back goes over both (point 75)", async () => {
    const view = renderView();
    const inner = view.frame.contentWindow!;
    inner.history.replaceState({ higaniBooking: "b" }, "");
    const stepBack = vi.fn();
    inner.addEventListener("popstate", stepBack);
    const go = vi.spyOn(window.history, "go");
    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
    expect(go).toHaveBeenCalledWith(-2);
    inner.dispatchEvent(new PopStateEvent("popstate"));
    // Her page inside does not answer it with a step back.
    expect(stepBack).not.toHaveBeenCalled();
    await waitFor(() => expect(view.onClose).toHaveBeenCalledTimes(1));
    go.mockRestore();
  });
});
