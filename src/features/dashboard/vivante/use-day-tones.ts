"use client";

import { useMemo } from "react";

import { useAccent } from "@/features/appearance/components/appearance-provider";
import { useFinish } from "@/features/appearance/components/finish-provider";

import { dayTones } from "./tones";

/** The colours of her living day, or null when hers opens as a poster. */
export function useDayTones() {
  const accent = useAccent();
  const { opening } = useFinish().finish;
  return useMemo(() => dayTones(opening, accent), [opening, accent]);
}
