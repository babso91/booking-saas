import { useEffect, type RefObject } from "react";

type Edge = "top" | "bottom";

function scrollPane(target: EventTarget | null) {
  if (!(target instanceof Element)) return null;
  const room = target.closest("[data-room]");
  if (!room) return null;

  for (
    let node: Element | null = target;
    node && node !== room;
    node = node.parentElement
  ) {
    if (
      !(node instanceof HTMLElement) ||
      node.scrollHeight - node.clientHeight <= 1
    )
      continue;
    const style = getComputedStyle(node);
    if (style.overflowY === "auto" || style.overflowY === "scroll") {
      // The innermost scrollable element owns the gesture, including text fields.
      return style.overscrollBehaviorY === "none" ? node : null;
    }
  }
  return null;
}

export function useScrollBoundary(ref: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const dashboard = ref.current;
    if (!dashboard || !CSS.supports("scale", "1 1")) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let pane: HTMLElement | null = null;
    let edge: Edge | null = null;
    let pressure = 0;
    let frame = 0;
    let idle = 0;
    let spring: Animation | null = null;
    let touch: {
      pane: HTMLElement;
      y: number;
      startX: number;
      startY: number;
    } | null = null;

    function reset() {
      window.clearTimeout(idle);
      cancelAnimationFrame(frame);
      frame = 0;
      spring?.cancel();
      spring = null;
      pane?.removeAttribute("data-scroll-pull");
      if (pane) pane.style.removeProperty("scale");
      pane = null;
      edge = null;
      pressure = 0;
    }

    function release() {
      if (!pane || spring) return;
      const current = pane.style.scale;
      if (!current) {
        reset();
        return;
      }
      cancelAnimationFrame(frame);
      frame = 0;
      spring = pane.animate([{ scale: current }, { scale: "1 1" }], {
        duration: 250,
        easing: "cubic-bezier(.2,.8,.3,1)",
        fill: "forwards",
      });
      spring.onfinish = reset;
    }

    function move(scroll: HTMLElement | null, delta: number) {
      if (
        !scroll ||
        reduced.matches ||
        scroll.closest("[data-motion]")?.getAttribute("data-motion") !==
          "standard"
      ) {
        release();
        return;
      }
      const next =
        delta < 0 && scroll.scrollTop <= 1
          ? "top"
          : delta > 0 &&
              scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop <= 1
            ? "bottom"
            : null;
      if (!next) {
        release();
        return;
      }
      if (pane !== scroll || edge !== next) reset();
      const limit = Math.min(24, scroll.clientHeight * 0.07);
      if (spring) {
        const currentPull =
          scroll.clientHeight - scroll.getBoundingClientRect().height;
        spring.cancel();
        spring = null;
        pressure =
          -limit *
          Math.log(1 - Math.min(0.98, Math.max(0, currentPull / limit)));
      }
      pane = scroll;
      edge = next;
      pressure = Math.min(limit * 3, pressure + Math.abs(delta) * 0.28);
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!pane?.isConnected || !edge) {
          reset();
          return;
        }
        // Compress toward the opposite edge, inside the existing scrollport.
        // The native scroll range and neighbouring navigation stay still.
        const pull = limit * (1 - Math.exp(-pressure / limit));
        pane.dataset.scrollPull = edge;
        pane.style.scale = `1 ${1 - pull / pane.clientHeight}`;
      });
    }

    function wheel(event: WheelEvent) {
      if (
        event.ctrlKey ||
        event.shiftKey ||
        Math.abs(event.deltaX) >= Math.abs(event.deltaY)
      )
        return;
      const scroll = scrollPane(event.target);
      const unit =
        event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? (scroll?.clientHeight ?? 1)
            : 1;
      move(scroll, event.deltaY * unit);
      window.clearTimeout(idle);
      idle = window.setTimeout(release, 85);
    }

    function touchStart(event: TouchEvent) {
      const finger = event.touches.length === 1 ? event.touches[0] : null;
      const scroll = finger && scrollPane(event.target);
      touch =
        finger && scroll
          ? {
              pane: scroll,
              y: finger.clientY,
              startX: finger.clientX,
              startY: finger.clientY,
            }
          : null;
      if (!touch) release();
    }

    function touchMove(event: TouchEvent) {
      if (!touch || event.touches.length !== 1) return;
      const finger = event.touches.item(0);
      if (!finger) return;
      const delta = touch.y - finger.clientY;
      touch.y = finger.clientY;
      if (
        Math.abs(finger.clientY - touch.startY) >
          Math.abs(finger.clientX - touch.startX) &&
        delta
      )
        move(touch.pane, delta);
    }

    function touchEnd() {
      touch = null;
      release();
    }

    const listeners = new AbortController();
    const options = { capture: true, passive: true, signal: listeners.signal };
    dashboard.addEventListener("wheel", wheel, options);
    dashboard.addEventListener("touchstart", touchStart, options);
    dashboard.addEventListener("touchmove", touchMove, options);
    dashboard.addEventListener("touchend", touchEnd, options);
    dashboard.addEventListener("touchcancel", touchEnd, options);
    reduced.addEventListener("change", reset, { signal: listeners.signal });
    return () => {
      listeners.abort();
      reset();
    };
  }, [ref]);
}
