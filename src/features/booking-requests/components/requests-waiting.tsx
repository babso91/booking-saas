import Link from "next/link";

import { ChevronRightIcon } from "@/components/ui/icons";
import styles from "@/features/platform-billing/components/page-stop-box.module.css";

/** Over her day: someone waits for a yes, and the slot is only held a while. */
export function RequestsWaiting({ count }: { count: number }) {
  return (
    <Link href="/app/requests" data-urgency="soon" className={styles.box}>
      <span className={styles.words}>
        <span className={styles.title}>
          {count > 1
            ? `${count} demandes attendent ta réponse`
            : "Une demande attend ta réponse"}
        </span>
        <span className={styles.text}>
          Sans réponse à temps, le créneau se libère.
        </span>
      </span>
      <span className={styles.action}>
        Répondre
        <ChevronRightIcon size={16} />
      </span>
    </Link>
  );
}
