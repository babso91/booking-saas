import { cn } from "@/lib/cn";

import styles from "./visit-stairs.module.css";

/** More visits than notches a phone can draw: one notch then counts several. */
const MOST = 40;

/**
 * One notch per visit, and the ground rises at each level: the same drawing
 * for the pro who sets the levels and the client who climbs them. The words
 * beside it say everything it shows.
 */
export function VisitStairs({
  thresholds,
  value,
  className,
}: {
  /** Visits each level starts at, in order. */
  thresholds: number[];
  /** Visits counted so far; none: the levels alone. */
  value?: number;
  className?: string;
}) {
  const last = thresholds.at(-1);
  if (!last) return null;
  const each = Math.ceil(last / MOST);
  const levels = new Map(thresholds.map((at) => [Math.ceil(at / each), at]));
  return (
    <div aria-hidden="true" className={cn(styles.stairs, className)}>
      {Array.from({ length: Math.ceil(last / each) }, (_, index) => {
        const starts = levels.get(index + 1);
        const at = starts ?? (index + 1) * each;
        const level = thresholds.filter((threshold) => threshold <= at).length;
        return (
          <i
            key={index}
            data-level={starts ? "" : undefined}
            data-done={value !== undefined && value >= at ? "" : undefined}
            style={{
              height: `${16 + (level / thresholds.length) * 64 + (starts ? 20 : 0)}%`,
              animationDelay: `${Math.min(index * 16, 480)}ms`,
            }}
          />
        );
      })}
    </div>
  );
}
