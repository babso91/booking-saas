let lastPress: { element: HTMLElement; at: number } | null = null;

export function recordSheetTrigger(target: EventTarget | null) {
  const element =
    target instanceof Element
      ? target.closest<HTMLElement>("button,a[href],[role=button]")
      : null;
  lastPress = element ? { element, at: performance.now() } : null;
}

export function sheetTrigger() {
  if (
    lastPress &&
    performance.now() - lastPress.at < 800 &&
    lastPress.element.isConnected
  )
    return lastPress.element;
  const active = document.activeElement;
  return active instanceof HTMLElement && active !== document.body
    ? active
    : null;
}

export function motionFromControl(
  panel: HTMLElement,
  opener: HTMLElement | null,
) {
  const root = document.documentElement;
  if (
    !opener ||
    !root.hasAttribute("data-appearance") ||
    root.dataset.motion !== "standard" ||
    typeof panel.animate !== "function" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return null;
  panel.setAttribute("data-from-control", "");
  const from = opener.getBoundingClientRect(),
    to = panel.getBoundingClientRect();
  if (!from.width || !to.width || !to.height) {
    panel.removeAttribute("data-from-control");
    return null;
  }
  const x = from.left + from.width / 2 - to.left - to.width / 2,
    y = from.top + from.height / 2 - to.top - to.height / 2;
  const scaleX = Math.min(1, Math.max(0.12, from.width / to.width)),
    scaleY = Math.min(1, Math.max(0.09, from.height / to.height));
  return panel.animate(
    [
      {
        transform: `translate(${x}px,${y}px) scale(${scaleX},${scaleY})`,
        opacity: 0.35,
      },
      { transform: "none", opacity: 1 },
    ],
    { duration: 215, easing: "cubic-bezier(.22,.77,.18,1)", fill: "both" },
  );
}
