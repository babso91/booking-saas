"use client";

import { useEffect, useRef, useState } from "react";

import { ChoiceChips } from "@/components/ui/choice-chips";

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
export const FAREWELL_NOTE_MAX = 500;

export type FarewellAnswer = { reason: string; note: string };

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
          const kept = await send({ reason, note: note.trim() }).catch(
            () => false,
          );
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
          Tu veux nous en dire plus ? (facultatif)
          <textarea
            value={note}
            maxLength={FAREWELL_NOTE_MAX}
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

/** Our own drawing. `level`: how far the puddle has risen. */
function Face({ mood, level }: { mood: "crying" | "brave"; level: number }) {
  const crying = mood === "crying";
  return (
    <svg
      viewBox="0 0 240 150"
      aria-hidden="true"
      className={styles.face}
      data-mood={mood}
      data-level={level}
    >
      <g className={styles.head}>
        <circle cx="120" cy="70" r="54" fill="#FFCF3F" />
        <circle cx="120" cy="70" r="54" fill="url(#farewell-shade)" />
        <g
          fill="none"
          stroke="#141414"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d={crying ? "M86 48 L104 40" : "M86 45 L103 45"} />
          <path d={crying ? "M154 48 L136 40" : "M154 45 L137 45"} />
          <path
            d={
              crying
                ? "M87 65 Q96 58 105 65 M135 65 Q144 58 153 65"
                : "M88 63 Q96 55 104 63 M136 63 Q144 55 152 63"
            }
          />
          {crying ? (
            <path
              className={styles.mouth}
              d="M99 103 Q120 78 141 103 Q120 97 99 103 Z"
              fill="#141414"
            />
          ) : (
            <path d="M99 88 Q120 106 141 88" />
          )}
        </g>
        {crying ? (
          <g fill="#6BB8F2">
            <path className={styles.stream} d="M90 69 h11 v42 h-11 z" />
            <path className={styles.stream} d="M139 69 h11 v42 h-11 z" />
          </g>
        ) : (
          <path d="M155 68 q7 10 0 15 q-7 -5 0 -15" fill="#6BB8F2" />
        )}
      </g>
      {crying ? (
        <>
          <g fill="#6BB8F2">
            <path
              className={styles.drop}
              data-side="left"
              d="M72 76 q8 12 0 18 q-8 -6 0 -18"
            />
            <path
              className={styles.drop}
              data-side="right"
              d="M168 76 q8 12 0 18 q-8 -6 0 -18"
            />
          </g>
          <ellipse
            className={styles.puddle}
            cx="120"
            cy="140"
            rx="62"
            ry="9"
            fill="#6BB8F2"
          />
        </>
      ) : null}
      <defs>
        <radialGradient id="farewell-shade" cx="0.38" cy="0.3" r="0.8">
          <stop offset="0.45" stopColor="#FFF3C0" stopOpacity="0.55" />
          <stop offset="1" stopColor="#F08A24" stopOpacity="0.5" />
        </radialGradient>
      </defs>
    </svg>
  );
}
