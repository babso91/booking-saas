import Link from "next/link";

import { ChevronRightIcon } from "@/components/ui/icons";
import { TRIAL_DAYS, type PageStop } from "@/features/platform-billing/model";

import styles from "./page-stop-box.module.css";

/** The small box over her day: her free days, one tick each, or the stop. */
export function PageStopBox({ stop }: { stop: PageStop }) {
  const { daysLeft } = stop;
  return (
    <Link
      href="/app/abonnement"
      data-urgency={stop.urgency}
      className={styles.box}
    >
      <span className={styles.words}>
        <span className={styles.title}>{stop.title}</span>
        {stop.urgency === "calm" ? null : (
          <span className={styles.text}>{stop.text}</span>
        )}
        {daysLeft ? (
          <span aria-hidden="true" className={styles.days}>
            {Array.from({ length: TRIAL_DAYS }, (_, day) => (
              <i
                key={day}
                data-left={day >= TRIAL_DAYS - daysLeft || undefined}
              />
            ))}
          </span>
        ) : null}
      </span>
      <span className={styles.action}>
        {stop.action}
        <ChevronRightIcon size={16} />
      </span>
    </Link>
  );
}
