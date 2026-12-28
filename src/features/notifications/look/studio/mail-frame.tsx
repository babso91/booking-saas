"use client";

import { useEffect, useRef, useState } from "react";

/** Where the living card goes: the address its picture has in the preview. */
export const LIVE = "data:,carte";

/**
 * An email as a mailbox shows it: a page of its own, where nothing leads
 * anywhere. No `sandbox`: without scripts, a page shows no canvas; what is
 * parsed here runs nothing, and every value of it is escaped. `onCard` receives the canvas standing where its card is.
 */
export function MailFrame({
  html,
  title,
  onCard,
  className,
}: {
  html: string;
  title: string;
  onCard?: (canvas: HTMLCanvasElement | undefined) => void;
  className?: string | undefined;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const card = useRef<HTMLCanvasElement>(undefined);
  const latest = useRef(onCard);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    latest.current = onCard;
  });
  useEffect(() => {
    const page = frame.current?.contentDocument;
    if (!ready || !page) return;
    const { documentElement: next } = new DOMParser().parseFromString(
      html,
      "text/html",
    );
    const place = next.querySelector<HTMLImageElement>(`img[src="${LIVE}"]`);
    const at = page.scrollingElement?.scrollTop ?? 0;
    // Hers to read, not to follow.
    for (const link of next.querySelectorAll("a")) link.tabIndex = -1;
    next.style.scrollbarWidth = "none";
    if (place) {
      // The same canvas from one change to the next: nothing blinks.
      card.current ??= Object.assign(page.createElement("canvas"), {
        width: 1200,
        height: 860,
      });
      const canvas = card.current;
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", place.alt);
      canvas.style.cssText = "display:block;width:100%;height:auto";
      canvas.style.borderRadius = place.style.borderRadius;
      place.replaceWith(canvas);
    }
    page.replaceChild(page.adoptNode(next), page.documentElement);
    page.scrollingElement?.scrollTo(0, at);
    latest.current?.(place ? card.current : undefined);
  }, [html, ready]);
  return (
    <iframe
      ref={frame}
      title={title}
      className={className}
      srcDoc="<!doctype html><title>E-mail</title>"
      onLoad={({ currentTarget }) => {
        currentTarget.contentDocument?.addEventListener("click", (event) =>
          event.preventDefault(),
        );
        setReady(true);
      }}
    />
  );
}
