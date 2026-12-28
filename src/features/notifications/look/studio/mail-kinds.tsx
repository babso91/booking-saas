"use client";

import type { ReactNode } from "react";

import { Choice, entries } from "@/features/loyalty/card/pages";

import type { Phrase } from "../../templates/customer";
import styles from "./emails.module.css";
import { mailNames } from "./sample";

/** Which email she looks at. */
export function Kinds({
  kind,
  onKind,
  children,
}: {
  kind: Phrase;
  onKind: (kind: Phrase) => void;
  children?: ReactNode;
}) {
  return (
    <div role="group" aria-label="Quel e-mail" className={styles.kinds}>
      {entries(mailNames).map(([id, name]) => (
        <Choice key={id} on={kind === id} onClick={() => onKind(id)}>
          {name}
        </Choice>
      ))}
      {children}
    </div>
  );
}
