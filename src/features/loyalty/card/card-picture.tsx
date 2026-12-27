"use client";

import { useEffect, useRef, type CSSProperties } from "react";

import styles from "./card.module.css";
import {
  loadFaces,
  printCard,
  room,
  standing,
  type Holder,
  type PrintedLook,
} from "./print";

/**
 * The card as a still picture, with where its holder stands said beside it:
 * light enough for a page that shows several.
 */
export function CardPicture({
  look,
  holder,
}: {
  look: PrintedLook;
  holder: Holder;
}) {
  const box = useRef<HTMLDivElement>(null);
  const key = JSON.stringify([{ ...look, logo: undefined }, holder]);
  const latest = useRef({ look, holder });
  useEffect(() => {
    latest.current = { look, holder };
  });
  useEffect(() => {
    let gone = false;
    const { look, holder } = latest.current;
    void loadFaces(look, look.salon + look.letter).then(() => {
      if (gone) return;
      const [front] = printCard(look, holder, {
        k: 0.4,
        side: "front",
        flat: true,
      });
      box.current?.replaceChildren(front!);
    });
    return () => {
      gone = true;
    };
  }, [key, look.logo]);

  const { field, pool, ink } = room(look);
  const now = standing(holder);
  return (
    <div
      className={`${styles.room} ${styles.picture}`}
      style={
        { "--field": field, "--pool": pool, "--on-field": ink } as CSSProperties
      }
    >
      <div ref={box} aria-hidden="true" />
      <p>
        <strong className="font-display">{now.balance}</strong> {now.unit}
        {now.line ? <span>{now.line}</span> : null}
      </p>
    </div>
  );
}
