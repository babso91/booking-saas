"use client";

import { useLayoutEffect, useRef } from "react";

export type SelectionPositions = Map<string, { rect: DOMRect; at: number }>;

/** Restart from the visible shape when a second choice interrupts a move. */
export function useSelectionIndicator(
  marks: SelectionPositions | undefined,
  lane: string,
  axis: Axis,
  id: string,
  column?: number,
) {
  const marker = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const element = marker.current;
    if (!element || !marks) return;
    // Place the persistent lens after measuring the previous position
    // in the cleanup, before measuring the new target.
    // Both lines: placed absolutely, an open end would run to the last column.
    if (column !== undefined)
      element.style.gridColumn = `${column} / ${column + 1}`;
    const box = element.getBoundingClientRect();
    const visible = box.width > 0 && box.height > 0;
    const previous = visible ? marks.get(lane) : undefined;
    if (visible) marks.delete(lane);
    const motion =
      element.closest<HTMLElement>("[data-motion]")?.dataset.motion;
    const preference = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const mayAnimate =
      motion === "standard" &&
      typeof element.animate === "function" &&
      !preference?.matches;
    let animation: Animation | undefined;
    if (
      previous &&
      performance.now() - previous.at < 200 &&
      mayAnimate &&
      (Math.abs(box.x - previous.rect.x) > 1 ||
        Math.abs(box.y - previous.rect.y) > 1)
    ) {
      animation = element.animate(stretchBetween(previous.rect, box, axis), {
        id,
        duration: 340,
        easing: "cubic-bezier(.32, .02, .14, 1)",
      });
    }
    const respectMotion = (event: MediaQueryListEvent) => {
      if (event.matches) animation?.cancel();
    };
    if (animation) {
      element.setAttribute("data-indicator-moving", "");
      const done = () => {
        if (
          !element.getAnimations?.().some((a) => a.id === id && a !== animation)
        )
          element.removeAttribute("data-indicator-moving");
      };
      void animation.finished.then(done, done);
      preference?.addEventListener("change", respectMotion);
    }

    return () => {
      preference?.removeEventListener("change", respectMotion);
      const live = element.getBoundingClientRect();
      const rect = live.width && live.height ? live : box;
      if (rect.width && rect.height)
        marks.set(lane, { rect, at: performance.now() });
      animation?.cancel();
    };
  }, [axis, id, lane, marks, column]);

  return marker;
}

type Axis = "x" | "y";

function stretchBetween(from: DOMRect, to: DOMRect, axis: Axis) {
  const x = from.left + (from.width - to.width) / 2 - to.left;
  const y = from.top + (from.height - to.height) / 2 - to.top;
  const scaleX = from.width / to.width;
  const scaleY = from.height / to.height;
  const distance = Math.abs(axis === "x" ? x : y);
  const length = axis === "x" ? to.width : to.height;
  const stretch = Math.min(distance / length, 1) * 0.58;

  return [
    { offset: 0, transform: frame(x, y, scaleX, scaleY) },
    {
      offset: 0.33,
      transform: shape(0.47, 1 + stretch, 0.91),
    },
    {
      offset: 0.77,
      transform: shape(0.97, 1 + stretch * 0.13, 0.98),
    },
    { offset: 0.9, transform: shape(1, 0.97, 1.02) },
    { offset: 1, transform: "none" },
  ];

  function shape(progress: number, along: number, across: number) {
    const width =
      (scaleX + (1 - scaleX) * progress) * (axis === "x" ? along : across);
    const height =
      (scaleY + (1 - scaleY) * progress) * (axis === "y" ? along : across);
    return frame(x * (1 - progress), y * (1 - progress), width, height);
  }
}

function frame(x: number, y: number, scaleX: number, scaleY: number) {
  return `translate(${x}px, ${y}px) scale(${scaleX}, ${scaleY})`;
}
