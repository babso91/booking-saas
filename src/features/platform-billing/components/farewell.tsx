"use client";

import { useEffect, useRef, useState } from "react";

import { ChoiceChips } from "@/components/ui/choice-chips";

import { Face } from "./face";
import styles from "./farewell.module.css";

const DRAMA = [
  "Pourquoi tu nous abandonnes ?",
  "Mais… pourquoi tu nous quittes ?",
  "Pourquoi tu nous lâches comme ça ?",
];
const REASONS = [
  { value: "price", label: "C’est trop cher" },
  { value: "bookings", label: "Pas assez de réservations" },
  { value: "missing", label: "Il me manque quelque chose" },
  { value: "hard", label: "C’est trop compliqué" },
  { value: "closing", label: "J’arrête mon activité" },
  { value: "other", label: "Autre chose" },
];
/** As feedbackSchema takes them. */
export const WORDS_MAX = 500;

export type FarewellAnswer = { answer?: string; note?: string };

/**
 * Asked once the subscription is stopped, never before: an answer, or
 * « Passer », changes nothing to it. The drama stays in the title and the
 * face; dates and money are said plainly above (SubscriptionNotice).
 */
export function Farewell({
  send,
  onSkip,
}: {
  /** Resolves to whether the answer was kept. */
  send: (answer: FarewellAnswer) => Promise<boolean>;
  onSkip: () => void;
}) {
  const [drama, setDrama] = useState(0);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [state, setState] = useState<"ask" | "sending" | "failed" | "thanks">(
    "ask",
  );
  const thanks = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (state === "thanks") thanks.current?.focus({ preventScroll: true });
  }, [state]);

  if (state === "thanks")
    return (
      <section className={styles.card} aria-labelledby="farewell-title">
        <Face mood="brave" level={0} />
        <h2
          id="farewell-title"
          ref={thanks}
          tabIndex={-1}
          className={styles.title}
        >
          Merci. On sèche nos larmes.
        </h2>
        <p className={styles.text}>
          On lit chaque réponse. Prends soin de toi, et reviens quand tu veux.
        </p>
      </section>
    );

  const sending = state === "sending";
  return (
    <section className={styles.card} aria-labelledby="farewell-title">
      <button
        type="button"
        aria-label="Faire pleurer encore plus"
        onClick={() => setDrama((was) => was + 1)}
        className={styles.poke}
      >
        {/* A new key: it bursts into tears again at each touch. */}
        <Face key={drama} mood="crying" level={Math.min(drama, 2)} />
      </button>
      <h2 id="farewell-title" className={styles.title}>
        {DRAMA[drama % DRAMA.length]}
      </h2>
      <p className={styles.text}>
        Ton choix est bien pris en compte. Si tu veux nous aider, dis-nous juste
        pourquoi.
      </p>
      <form
        className={styles.form}
        onSubmit={async (event) => {
          event.preventDefault();
          if (sending) return;
          setState("sending");
          const kept = await send({
            answer: reason || undefined,
            note: note.trim() || undefined,
          }).catch(() => false);
          setState(kept ? "thanks" : "failed");
        }}
      >
        <ChoiceChips
          legend={<span className="sr-only">Ta raison</span>}
          name="farewell-reason"
          value={reason}
          options={REASONS}
          onChange={setReason}
        />
        <label className={styles.note}>
          {reason === "missing"
            ? "Il te manque quoi ? (facultatif)"
            : "Tu veux nous en dire plus ? (facultatif)"}
          <textarea
            value={note}
            maxLength={WORDS_MAX}
            rows={3}
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
        {state === "failed" ? (
          <p role="alert" className={styles.failed}>
            Ta réponse n’est pas partie. Réessaie, ou passe : ça ne change rien
            à ta résiliation.
          </p>
        ) : null}
        <div className={styles.actions}>
          <button type="button" onClick={onSkip} className={styles.skip}>
            Passer
          </button>
          <button
            type="submit"
            disabled={sending || !(reason || note.trim())}
            className={styles.send}
          >
            {sending ? "Un instant…" : "Envoyer"}
          </button>
        </div>
      </form>
    </section>
  );
}
