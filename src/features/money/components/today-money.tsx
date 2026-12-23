"use client";

import Link from "next/link";

import { ChevronRightIcon } from "@/components/ui/icons";
import { Crystal } from "@/features/appearance/optics/crystal";
import { useDashboardStyle } from "@/features/appearance/components/appearance-provider";
import { cn } from "@/lib/cn";

import { Amount, useHiddenMoney } from "../amount";
import type { MoneyBook } from "../model";
import styles from "./today-money.module.css";

/** Today's money on her day: what came in, what waits for her word. */
export function TodayMoney({
  todayReceived,
  dueCount,
  dueTotal,
  currency,
  className,
}: Pick<MoneyBook, "todayReceived" | "dueCount" | "dueTotal" | "currency"> & {
  className?: string;
}) {
  const look = useDashboardStyle();
  const [hidden] = useHiddenMoney();
  return (
    <Link
      href="/app/money"
      data-look={look}
      data-soon={dueCount ? "" : undefined}
      className={cn(
        styles.line,
        look === "ecrin" && "ecrin-object ecrin-press",
        className,
      )}
    >
      {look === "ecrin" ? <Crystal kind="card" /> : null}
      <span className={styles.label}>Reçu aujourd’hui</span>
      <Amount
        value={todayReceived}
        currency={currency}
        className={styles.amount}
      />
      <span className={styles.soon}>
        {dueCount ? (
          <>
            {hidden ? null : (
              <>
                <Amount value={dueTotal} currency={currency} />{" "}
              </>
            )}
            {hidden
              ? `${dueCount} paiement${dueCount > 1 ? "s" : ""} à confirmer`
              : `à confirmer · ${dueCount}`}
          </>
        ) : (
          "Tout est noté"
        )}
      </span>
      <ChevronRightIcon size={18} className={styles.go} />
    </Link>
  );
}
