type SheetTrigger = { element: HTMLElement; bounds: DOMRect };
let lastPress: (SheetTrigger & { at: number }) | null = null;

export function recordSheetTrigger(target: EventTarget | null) {
  const element =
    target instanceof Element
      ? target.closest<HTMLElement>("button,a[href],[role=button]")
      : null;
  lastPress = element
    ? { ...readTrigger(element), at: performance.now() }
    : null;
}

function readTrigger(element: HTMLElement): SheetTrigger {
  const surface =
    element.closest<HTMLElement>("[data-sheet-origin]") ?? element;
  return { element, bounds: surface.getBoundingClientRect() };
}

export function sheetTrigger(
  explicit?: HTMLElement | null,
): SheetTrigger | null {
  if (explicit) return readTrigger(explicit);
  const recent = lastPress;
  if (recent && performance.now() - recent.at < 800) {
    return recent.element.isConnected ? readTrigger(recent.element) : recent;
  }
  const active = document.activeElement;
  return active instanceof HTMLElement &&
    active.matches("button,a[href],[role=button]")
    ? readTrigger(active)
    : null;
}

export function motionFromControl(panel: HTMLElement, from?: DOMRect) {
  const root = document.documentElement;
  if (
    !from?.width ||
    !from.height ||
    from.bottom <= 0 ||
    from.top >= window.innerHeight ||
    root.dataset.motion !== "standard" ||
    typeof panel.animate !== "function" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return null;

  panel.setAttribute("data-from-control", "");
  const to = panel.getBoundingClientRect();
  if (!to.width || !to.height) {
    panel.removeAttribute("data-from-control");
    return null;
  }

  const x = from.left + from.width / 2 - to.left - to.width / 2;
  const y = from.top + from.height / 2 - to.top - to.height / 2;
  const inline = Math.max(0, (to.width - from.width) / 2);
  const block = Math.max(0, (to.height - from.height) / 2);
  // Move an opaque surface, revealing its contents after it starts to grow.
  // Translating the panel and opening its clip avoids rescaling its text.
  return panel.animate(
    [
      {
        transform: `translate(${x}px, ${y}px)`,
        clipPath: `inset(${block}px ${inline}px round 20px)`,
      },
      { transform: "translate(0, 0)", clipPath: "inset(0px round 0px)" },
    ],
    {
      id: "pro-sheet-morph",
      duration: 240,
      easing: "cubic-bezier(.22,.77,.18,1)",
      fill: "both",
    },
  );
}
