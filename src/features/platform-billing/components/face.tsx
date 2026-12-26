import styles from "./farewell.module.css";

const MOODS = {
  crying: {
    brows: "M86 48 L104 40 M154 48 L136 40",
    eyes: "M87 65 Q96 58 105 65 M135 65 Q144 58 153 65",
    mouth: "M99 103 Q120 78 141 103 Q120 97 99 103 Z",
  },
  brave: {
    brows: "M86 45 L103 45 M154 45 L137 45",
    eyes: "M88 63 Q96 55 104 63 M136 63 Q144 55 152 63",
    mouth: "M99 88 Q120 106 141 88",
  },
  loved: {
    brows: "M87 43 Q95 36 103 42 M153 43 Q145 36 137 42",
    eyes: "M86 65 Q96 52 106 65 M134 65 Q144 52 154 65",
    mouth: "M92 80 H148 Q146 110 120 110 Q94 110 92 80 Z",
  },
  mixed: {
    brows: "M87 46 L104 46 M153 38 L137 43",
    eyes: "M96 60 V66 M144 60 V66",
    mouth: "M100 94 Q112 86 122 93 T142 91",
  },
  disliked: {
    brows: "M87 47 L104 41 M153 47 L136 41",
    eyes: "M96 60 V66 M144 60 V66",
    mouth: "M100 99 Q120 82 140 99",
  },
} as const;

/**
 * Our own drawing. `level`: how far the puddle has risen. `close`: the head
 * alone, as an answer to tap.
 */
export function Face({
  mood,
  level = 0,
  close = false,
}: {
  mood: keyof typeof MOODS;
  level?: number;
  close?: boolean;
}) {
  const crying = mood === "crying";
  const { brows, eyes, mouth } = MOODS[mood];
  return (
    <svg
      viewBox={close ? "62 12 116 116" : "0 0 240 150"}
      aria-hidden="true"
      className={styles.face}
      data-mood={mood}
      data-level={level}
      data-close={close || undefined}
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
          <path d={brows} />
          <path d={eyes} />
          {crying || mood === "loved" ? (
            <path
              className={crying ? styles.mouth : ""}
              d={mouth}
              fill="#141414"
            />
          ) : (
            <path d={mouth} />
          )}
        </g>
        {crying ? (
          <g fill="#6BB8F2">
            <path className={styles.stream} d="M90 69 h11 v42 h-11 z" />
            <path className={styles.stream} d="M139 69 h11 v42 h-11 z" />
          </g>
        ) : mood === "brave" ? (
          <path d="M155 68 q7 10 0 15 q-7 -5 0 -15" fill="#6BB8F2" />
        ) : null}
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
