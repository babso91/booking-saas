"use client";

import { useEffect, useRef, useState } from "react";

import { Face } from "./face";
import { WORDS_MAX } from "./farewell";
import styles from "./farewell.module.css";

const VERDICTS = [
  { value: "loved", label: "Kiffé" },
  { value: "mixed", label: "Mitigé" },
  { value: "disliked", label: "Pas trop" },
] as const;
type Verdict = (typeof VERDICTS)[number]["value"];
type Side = "liked" | "disliked";

const ASKED: Record<Side, string> = {
  liked: "Qu’est-ce qui t’a plu ?",
  disliked: "Qu’est-ce qui t’a moins plu ?",
};
/** What is asked first: what the verdict is about. */
const FIRST: Record<Verdict, { title: string; side: Side }> = {
  loved: { title: "Yes ! Qu’est-ce qui t’a fait kiffer ?", side: "liked" },
  mixed: { title: "On t’écoute. Tu as aimé quoi ?", side: "liked" },
  disliked: { title: "Aïe. Qu’est-ce qui n’a pas marché ?", side: "disliked" },
};

export type TrialAnswer = {
  answer?: Verdict;
  liked?: string;
  disliked?: string;
};

/**
 * « Alors, t’as kiffé ? », once the trial is over (trialFeedbackDue): one
 * question at a time, never before what opens her page again.
 */
export function TrialFeedback({
  send,
}: {
  /** Resolves to whether it was kept; nothing in it: « not now ». */
  send: (answer: TrialAnswer) => Promise<boolean>;
}) {
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [second, setSecond] = useState(false);
  const [words, setWords] = useState<Record<Side, string>>({
    liked: "",
    disliked: "",
  });
  const [state, setState] = useState<
    "ask" | "sending" | "failed" | "thanks" | "later"
  >("ask");
  const title = useRef<HTMLHeadingElement>(null);
  const moved = verdict !== null || state === "thanks";
  // Each question takes the place of the one before: the title says so.
  useEffect(() => {
    if (moved) title.current?.focus({ preventScroll: true });
  }, [moved, second, state === "thanks"]); // eslint-disable-line react-hooks/exhaustive-deps -- the steps themselves

  if (state === "later") return null;
  if (state === "thanks")
    return (
      <section className={styles.card} aria-labelledby="trial-title">
        <Face mood={verdict === "disliked" ? "brave" : "loved"} />
        <h2 id="trial-title" ref={title} tabIndex={-1} className={styles.title}>
          Merci, ça compte vraiment.
        </h2>
        <p className={styles.text}>
          On lit chaque réponse, et c’est comme ça qu’on améliore Higani.
        </p>
      </section>
    );

  if (!verdict)
    return (
      <section className={styles.card} aria-labelledby="trial-title">
        <h2 id="trial-title" className={styles.title}>
          Alors, t’as kiffé ?
        </h2>
        <p className={styles.text}>
          Ton essai est terminé. Dis-nous la vérité, même si ça pique.
        </p>
        <div className={styles.verdicts}>
          {VERDICTS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              onClick={() => setVerdict(value)}
              className={styles.verdict}
            >
              <Face mood={value} close />
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={styles.later}
          onClick={() => {
            // Gone at once; kept if it can be, else asked another day.
            setState("later");
            void send({}).catch(() => false);
          }}
        >
          Pas maintenant
        </button>
      </section>
    );

  const first = FIRST[verdict];
  const side: Side = second
    ? first.side === "liked"
      ? "disliked"
      : "liked"
    : first.side;
  const asked = second ? `Et ${ASKED[side].toLowerCase()}` : first.title;
  const sending = state === "sending";
  return (
    <section className={styles.card} aria-labelledby="trial-title">
      <Face mood={verdict} />
      <h2 id="trial-title" ref={title} tabIndex={-1} className={styles.title}>
        {asked}
      </h2>
      <form
        className={styles.form}
        onSubmit={async (event) => {
          event.preventDefault();
          if (sending) return;
          if (!second) {
            setSecond(true);
            return;
          }
          setState("sending");
          const kept = await send({
            answer: verdict,
            liked: words.liked.trim() || undefined,
            disliked: words.disliked.trim() || undefined,
          }).catch(() => false);
          setState(kept ? "thanks" : "failed");
        }}
      >
        <label className={styles.note}>
          Avec tes mots (facultatif)
          <textarea
            key={side}
            value={words[side]}
            maxLength={WORDS_MAX}
            rows={3}
            onChange={(event) =>
              setWords((was) => ({ ...was, [side]: event.target.value }))
            }
          />
        </label>
        {state === "failed" ? (
          <p role="alert" className={styles.failed}>
            Ta réponse n’est pas partie. Réessaie dans un instant.
          </p>
        ) : null}
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.skip}
            onClick={() => (second ? setSecond(false) : setVerdict(null))}
          >
            Retour
          </button>
          <button type="submit" disabled={sending} className={styles.send}>
            {sending ? "Un instant…" : second ? "Envoyer" : "Suivant"}
          </button>
        </div>
      </form>
    </section>
  );
}
