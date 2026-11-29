"use client";

import {
  useEffect,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";

import { recordSheetTrigger } from "@/components/ui/sheet-motion";

const lost = () =>
  document.activeElement === null || document.activeElement === document.body;

/**
 * A small menu opened by a button (Studio and Écrin, on a phone). Focus is
 * never lost when it closes: back on its button, unless she has moved on, and
 * on `fallback` if that button itself goes away.
 */
export function useOptionsMenu(fallback: RefObject<HTMLElement | null>) {
  const [open, setOpen] = useState(false);
  const [rendered, setRendered] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const movement = useRef<Animation | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const press = useRef<AbortController | null>(null);

  useLayoutEffect(() => {
    const panel = menu.current,
      button = trigger.current;
    if (
      !rendered ||
      !panel ||
      !button ||
      typeof panel.animate !== "function" ||
      panel.closest<HTMLElement>("[data-motion]")?.dataset.motion !==
        "standard" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const box = panel.getBoundingClientRect(),
      anchor = button.getBoundingClientRect();
    const x = Math.max(
      0,
      Math.min(box.width, anchor.left + anchor.width / 2 - box.left),
    );
    const origin = `${x}px 0px`;
    const clipLeft = Math.max(0, x - anchor.width / 2);
    const clipRight = Math.max(0, box.width - x - anchor.width / 2);
    const clipBottom = Math.max(0, box.height - anchor.height);
    const animation = panel.animate(
      [
        {
          transformOrigin: origin,
          transform: "translateY(-8px)",
          clipPath: `inset(0 ${clipRight}px ${clipBottom}px ${clipLeft}px round 14px)`,
        },
        {
          transformOrigin: origin,
          transform: "none",
          clipPath: "inset(-28px)",
        },
      ],
      {
        id: "pro-options-anchor",
        duration: 155,
        easing: "cubic-bezier(.2,.75,.2,1)",
        fill: "both",
      },
    );
    movement.current = animation;
    return () => {
      animation.onfinish = null;
      animation.cancel();
      movement.current = null;
    };
  }, [rendered]);

  const close = useCallback((immediate = false) => {
    setOpen(false);
    const animation = movement.current;
    if (
      immediate ||
      !animation ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setRendered(false);
      return;
    }
    animation.onfinish = () => setRendered(false);
    animation.updatePlaybackRate(-1.4);
    animation.play();
  }, []);

  function toggle() {
    if (open) {
      close();
      return;
    }
    trigger.current?.focus({ preventScroll: true });
    const animation = movement.current;
    if (animation) {
      animation.onfinish = null;
      animation.updatePlaybackRate(1);
      animation.play();
    }
    setRendered(true);
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const active = document.activeElement;
      if (
        lost() ||
        fallback.current?.contains(active) ||
        root.current?.contains(active)
      )
        trigger.current?.focus({ preventScroll: true });
      close();
    };
    const onPointerDown = (event: Event) => {
      if (root.current?.contains(event.target as Node)) return;
      close();
      // What she pressed takes the focus; if it cannot, nothing is lost. A
      // press that ends without a click (she was scrolling) moves nothing.
      const current = new AbortController();
      press.current = current;
      const { signal } = current;
      const end = () => current.abort();
      document.addEventListener(
        "click",
        () => {
          end();
          if (lost()) trigger.current?.focus({ preventScroll: true });
        },
        { signal },
      );
      document.addEventListener("pointercancel", end, {
        signal,
        capture: true,
      });
      document.addEventListener("pointerdown", end, { signal, capture: true });
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [close, fallback, open]);

  // That press outlives the menu's opening, not the menu.
  useEffect(() => () => press.current?.abort(), []);

  // The menu goes away with its button (the screen widened): only a focus
  // that was inside moves, never one she has placed elsewhere.
  useLayoutEffect(() => {
    const menu = root.current;
    const destination = fallback.current;
    return () => {
      if (menu?.contains(document.activeElement))
        destination?.focus({ preventScroll: true });
    };
  }, [fallback]);

  return {
    open,
    rendered,
    root,
    trigger,
    menu,
    toggle,
    /** An option that opens something else: which will give focus back here. */
    leaveFor: (next: () => void) => {
      trigger.current?.focus();
      recordSheetTrigger(trigger.current);
      close(true);
      next();
    },
  };
}
