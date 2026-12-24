import type { CSSProperties } from "react";

import { dayTones, toneAt } from "@/features/dashboard/vivante/tones";

import type { Finish } from "../finish";
import type { StyleId } from "../palettes";

// « Aujourd’hui » in small, in each style: the same drawing for the four
// choices and for the mirror that follows her while she adjusts. Everything
// is in em of its own width and in the tokens around it, so it is always
// her colours, at any size.

const CARNET = "var(--font-carnet-serif), Georgia, serif";
const MONO = "var(--font-carnet-mono), monospace";

/** Four visits of a day: where they start and how long they last, in %. */
const visits = [
  [2, 22, "done"],
  [27, 13, "done"],
  [46, 24, "now"],
  [74, 24, "next"],
] as const;

export function StylePortrait({
  id,
  opening,
  accent,
}: {
  id: StyleId;
  opening: Finish["opening"];
  accent: string | null;
}) {
  return (
    <span aria-hidden="true" className="@container block w-full">
      <span
        className="block h-[11em] w-full overflow-hidden rounded-[0.9em] border border-line text-ink select-none"
        style={{
          background: "var(--paper)",
          fontSize: "calc(100cqi / 24)",
          lineHeight: 1,
        }}
      >
        {id === "studio" ? (
          <Studio opening={opening} accent={accent} />
        ) : id === "ecrin" ? (
          <Ecrin living={opening !== "affiche"} />
        ) : id === "carnet" ? (
          <Carnet />
        ) : (
          <Classique />
        )}
      </span>
    </span>
  );
}

function Classique() {
  return (
    <span className="flex h-full flex-col justify-between p-[1.1em]">
      <span className="flex flex-col gap-[0.35em]">
        <span className="text-[0.95em] font-semibold text-accent-strong">
          Créneau en cours
        </span>
        <span
          className="text-[3.7em]"
          style={{ fontFamily: "var(--font-serif), Georgia, serif" }}
        >
          Sarah Benali
        </span>
      </span>
      <span className="relative block h-[2.9em] rounded-[0.7em] bg-(--sand)">
        <i
          className="absolute inset-y-[-0.45em] w-[0.16em] rounded-full bg-(--accent)"
          style={{ left: "58%" }}
        />
        {visits.map(([left, width, state]) => (
          <i
            key={left}
            className="absolute inset-y-[0.3em] rounded-[0.5em]"
            style={{
              left: `${left}%`,
              width: `${width}%`,
              background:
                state === "now"
                  ? "var(--signature)"
                  : state === "next"
                    ? "var(--ink)"
                    : "var(--sand-deep)",
            }}
          />
        ))}
      </span>
    </span>
  );
}

function Studio({
  opening,
  accent,
}: {
  opening: Finish["opening"];
  accent: string | null;
}) {
  const tones = dayTones(opening, accent);
  const at = (along: number) =>
    tones ? toneAt(tones, along) : "var(--on-signature)";
  return (
    <span
      className="flex h-full flex-col justify-between px-[1em] pt-[0.9em] pb-[1em]"
      style={{ background: tones?.field ?? "var(--signature)" }}
    >
      <span
        className="font-condensed w-fit bg-clip-text text-[8.2em] leading-[0.8] font-black text-transparent tabular-nums"
        style={{
          backgroundImage: `linear-gradient(90deg, ${at(0)}, ${at(0.5)}, ${at(1)})`,
        }}
      >
        14.05
      </span>
      <span className="flex h-[1.5em] gap-[0.5em]">
        {visits.map(([left, width, state]) => (
          <i
            key={left}
            className="rounded-full"
            style={{
              flex: width,
              background:
                state === "now" && tones ? tones.loud : at((left + 10) / 100),
              opacity: tones || state !== "done" ? 1 : 0.45,
            }}
          />
        ))}
      </span>
    </span>
  );
}

function Ecrin({ living }: { living: boolean }) {
  return (
    <span className="flex h-full items-center gap-[1.4em] px-[1.2em]">
      <Dial living={living} className="size-[8.8em] shrink-0" />
      <span className="flex min-w-0 flex-col gap-[0.5em]">
        <span className="font-engraved text-[2.5em]">Sarah</span>
        <span className="text-[1.05em] whitespace-nowrap text-ink-soft">
          jusqu’à 14 h 45
        </span>
        <span className="mt-[0.3em] block h-[0.5em] w-[8em] overflow-hidden rounded-full bg-(--accent-soft)">
          <i className="block h-full w-[47%] rounded-full bg-(--accent)" />
        </span>
      </span>
    </span>
  );
}

/** Three visits on the ring, engraved or in grains. */
export function Dial({
  living,
  className,
}: {
  living: boolean;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 96 96" aria-hidden="true" className={className}>
      <circle
        cx="48"
        cy="48"
        r="44"
        fill="var(--paper-raised)"
        stroke="var(--line-strong)"
      />
      {[
        ["M14 62A37 37 0 0 1 17 27", "var(--ink-muted)"],
        ["M27 18A37 37 0 0 1 59 13", "var(--accent)"],
        ["M73 21A37 37 0 0 1 84 58", "var(--ink)"],
      ].map(([d = "", stroke]) =>
        (living ? [-2.6, 0, 2.6] : [0]).map((aside, row) => (
          <path
            key={d + aside}
            d={d}
            fill="none"
            stroke={stroke}
            strokeWidth={living ? 1.9 : 6}
            strokeLinecap="round"
            strokeDasharray={living ? "0 3.1" : undefined}
            strokeDashoffset={row * 1.4}
            transform={`translate(48 48) scale(${1 + aside / 37}) translate(-48 -48)`}
          />
        )),
      )}
      <path
        d="M48 48L49.6 21"
        stroke="var(--accent)"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="48" cy="48" r="2.6" fill="var(--accent)" />
    </svg>
  );
}

function Carnet() {
  const line = (time: string, name: string, style?: CSSProperties) => (
    <span className="flex items-baseline gap-[1em] border-t border-line pt-[0.45em]">
      <span
        className="text-[0.85em] text-ink-soft"
        style={{ fontFamily: MONO }}
      >
        {time}
      </span>
      <span className="px-[0.1em] text-[1.35em]" style={style}>
        {name}
      </span>
    </span>
  );
  return (
    <span
      className="flex h-full flex-col justify-between px-[1.2em] pt-[0.7em] pb-[0.9em]"
      style={{ fontFamily: CARNET }}
    >
      <span className="text-[4.9em] font-light italic">Mardi</span>
      <span className="flex flex-col gap-[0.5em]">
        {line("13:30", "Sarah Benali", {
          background:
            "linear-gradient(transparent 55%, var(--accent-soft) 55% 95%, transparent 95%)",
        })}
        {line("15:00", "Léa Fontaine")}
      </span>
    </span>
  );
}
