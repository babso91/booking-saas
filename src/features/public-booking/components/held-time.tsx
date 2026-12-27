import type { CSSProperties } from "react";

import type { PaymentLook } from "../client/payment-look";
import styles from "./payment-step.module.css";

// The ten minutes her slot is kept, drawn by each universe in its own matter:
// a thread, a halo, petals, a sun going down… Decoration only: the minutes
// are always written beside it.

const at = (index: number) => ({ "--i": index }) as CSSProperties;
const grains = Array.from({ length: 132 }, (_, index) => {
  const turn = (index / 132) * Math.PI * 2;
  // Scattered the same way for everyone: no two renders apart.
  const drift = Math.sin(index * 12.9898) * 43758.5453;
  const out = 84 + (drift - Math.floor(drift)) * 13;
  return {
    x: +(Math.sin(turn) * out).toFixed(2),
    y: +(-Math.cos(turn) * out).toFixed(2),
    size: +(0.8 + ((index * 7) % 5) * 0.32).toFixed(2),
  };
});

export function HeldTime({ look }: { look: PaymentLook }) {
  if (look === "sensoriel")
    return (
      <svg viewBox="-100 -100 200 200" aria-hidden="true">
        <circle r="92" className={styles.track} />
        <circle r="92" pathLength="1" className={styles.drain} />
      </svg>
    );
  if (look === "nuee")
    return (
      <svg viewBox="-100 -100 200 200" aria-hidden="true">
        {grains.map(({ x, y, size }, index) => (
          <circle key={index} cx={x} cy={y} r={size} style={at(index / 132)} />
        ))}
      </svg>
    );
  if (look === "floraison")
    return (
      <svg viewBox="-100 -100 200 200" aria-hidden="true">
        {Array.from({ length: 10 }, (_, index) => (
          <g key={index} transform={`rotate(${index * 36 + 18})`}>
            <path
              d="M0 -40C-23 -52 -33 -84 -9 -97Q0 -90 9 -97C33 -84 23 -52 0 -40Z"
              style={at(index / 10)}
            />
          </g>
        ))}
      </svg>
    );
  if (look === "trace")
    return (
      <svg aria-hidden="true">
        <rect x="1.5" y="1.5" rx="22" pathLength="1" className={styles.track} />
        <rect x="1.5" y="1.5" rx="22" pathLength="1" className={styles.drain} />
      </svg>
    );
  if (look === "expressif")
    return (
      <span aria-hidden="true" className={styles.blocks}>
        {Array.from({ length: 10 }, (_, index) => (
          <i key={index} style={at(index / 10)} />
        ))}
      </span>
    );
  // Horizon's sun and Matière's bead are the same travelling piece.
  return (
    <span aria-hidden="true" className={styles.run}>
      <i />
    </span>
  );
}
