"use client";

// Higani point 21: a long content she chose to fold (her text, her reviews,
// her questions, a category) opens in place. While it is open, « Replier »
// stays at the bottom of the screen until its end: deep in it (her 26th
// review), she folds it without going back up, and lands on its start.

/** Past this many items, an unfolded list keeps « Replier » at hand. */
export const FOLD_BACK_AFTER = 6;

export function FoldBack({
  label,
  onFold,
  start,
  focus,
}: {
  label: string;
  onFold: () => void;
  /** Where it starts: the page comes back to it once folded. */
  start: () => HTMLElement | null;
  /** What opens it again, focused once folded (else `start`). */
  focus?: () => HTMLElement | null;
}) {
  return (
    <div className="pointer-events-none sticky bottom-[calc(var(--quick-book,env(safe-area-inset-bottom))+1rem)] z-20 mt-4 flex justify-center">
      <button
        type="button"
        onClick={() => {
          const to = start();
          onFold();
          requestAnimationFrame(() => {
            if (!to) return;
            const top = to.getBoundingClientRect().top;
            // Above the screen once folded: back to it, under her header.
            if (top < 80)
              window.scrollBy({
                top: top - 96,
                behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
                  .matches
                  ? "auto"
                  : "smooth",
              });
            (focus?.() ?? to).focus({ preventScroll: true });
          });
        }}
        className="pointer-events-auto flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-[var(--u-ink,var(--ink))] px-5 text-[14px] font-semibold text-[var(--u-bg,var(--paper))] shadow-[0_6px_24px_rgba(0,0,0,0.25)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--u-ink,var(--ink))]"
      >
        {label}
        <span aria-hidden="true">↑</span>
      </button>
    </div>
  );
}
