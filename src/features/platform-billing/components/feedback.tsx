"use client";

import { useEffect, useState } from "react";

import { giveFeedbackAction } from "@/features/platform-billing/actions";

import { Farewell } from "./farewell";
import { TrialFeedback } from "./trial-feedback";

const give = (kind: "leaving" | "trial") => async (answer: object) =>
  (await giveFeedbackAction({ kind, ...answer })).ok;

/**
 * The question on leaving, only right after she stopped it here: coming back
 * later to a subscription already stopped, she is not asked again.
 */
export function LeavingQuestion({ stopping }: { stopping: boolean }) {
  const [before] = useState(stopping);
  const [skipped, setSkipped] = useState(false);
  const asking = stopping && !before && !skipped;
  // She stopped it at the foot of the page; what it changes is said at its top.
  useEffect(() => {
    if (asking) window.scrollTo({ top: 0 });
  }, [asking]);
  return asking ? (
    <Farewell send={give("leaving")} onSkip={() => setSkipped(true)} />
  ) : null;
}

export function TrialQuestion() {
  return <TrialFeedback send={give("trial")} />;
}
