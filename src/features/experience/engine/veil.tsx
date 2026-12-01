"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";

/**
 * Its opacity, faded to `value` at each change. Its final value stands under
 * the fade from the start: when a fade ends, Safari shows what is under it.
 * Not a CSS transition: with less motion it would become a jump.
 */
export function useFade(ref: RefObject<HTMLElement | null>, value: number) {
  const [first] = useState(value);
  const shown = useRef(value);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || shown.current === value) return;
    shown.current = value;
    const from = getComputedStyle(node).opacity;
    node.getAnimations().forEach((animation) => animation.cancel());
    node.style.opacity = String(value);
    node.animate([{ opacity: from }, { opacity: value }], {
      duration: 700,
      easing: "ease-out",
    });
  }, [ref, value]);
  return first;
}

/**
 * Behind a text set on a photo (Higani point 130): it follows the text, its
 * top melts into the photo, and its strength only ever changes in a fade.
 */
export function Veil({
  color,
  strength,
  className = "-top-40 -bottom-[100svh]",
}: {
  color: string;
  strength: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const opacity = useFade(ref, strength);
  const at = (share: number) =>
    `color-mix(in srgb, ${color} ${share * 100}%, transparent)`;
  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-veil=""
      className={`pointer-events-none absolute inset-x-0 -z-10 ${className}`}
      style={{
        opacity,
        background: `linear-gradient(180deg, transparent, ${at(0.25)} 3.5rem, ${at(0.7)} 7rem, ${color} 9.5rem)`,
      }}
    />
  );
}
