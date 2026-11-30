"use client";

import { motion } from "motion/react";

/**
 * Behind a text set on a photo (Higani point 130): it follows the text, its
 * top melts into the photo, and its strength only ever changes in a fade.
 */
export function Veil({
  color,
  strength,
  className = "-top-40 -bottom-[100svh]",
}: {
  color: string;
  strength: number;
  className?: string;
}) {
  const at = (share: number) =>
    `color-mix(in srgb, ${color} ${share * 100}%, transparent)`;
  return (
    <motion.span
      aria-hidden="true"
      data-veil=""
      // Not a CSS transition: with less motion it would become a jump.
      initial={false}
      animate={{ opacity: strength }}
      transition={{ duration: 0.7, ease: "easeOut" }}
      className={`pointer-events-none absolute inset-x-0 -z-10 ${className}`}
      style={{
        background: `linear-gradient(180deg, transparent, ${at(0.25)} 3.5rem, ${at(0.7)} 7rem, ${color} 9.5rem)`,
      }}
    />
  );
}
