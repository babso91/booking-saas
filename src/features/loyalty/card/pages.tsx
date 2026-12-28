"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import {
  FULL_INSET,
  insetOf,
  markReturn,
  triggerOf,
} from "@/features/experience/engine/origin";

import styles from "./card.module.css";
import type { ReadLogo } from "./logo";
import {
  contrast,
  drawMotif,
  fonts,
  harmonies,
  initial,
  loadFaces,
  metals,
  mix,
  motifs,
  patterns,
  type Dressed,
  type Logo,
  type Trio,
} from "./print";
import type { LoyaltyCardLook } from "./schemas";

// What every workshop of hers has in common: the loyalty card's, the emails'.

const foils = [
  [null, "Sans dorure"],
  ["or", "Or"],
  ["argent", "Argent"],
  ["cuivre", "Cuivre"],
  ["rose", "Or rose"],
] as const;
export const entries = <K extends string, V>(record: Record<K, V>) =>
  Object.entries(record) as [K, V][];
const graphemes = new Intl.Segmenter("fr", { granularity: "grapheme" });
export const atMost3 = (text: string) =>
  [...graphemes.segment(text)]
    .slice(0, 3)
    .map(({ segment }) => segment)
    .join("");

export const foil = (id: NonNullable<LoyaltyCardLook["metal"]>) =>
  `linear-gradient(135deg,#fff,${metals[id]} 42%,${mix(metals[id], "#000000", 0.35)} 60%,${metals[id]} 80%)`;

/** The workshop grows from what was tapped, and returns to it. */
export function useOpening() {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current!;
    const opener = triggerOf(null);
    const box = opener?.getBoundingClientRect();
    element.showModal();
    if (box && !matchMedia("(prefers-reduced-motion: reduce)").matches)
      element.animate?.(
        [{ clipPath: insetOf(box, 28) }, { clipPath: FULL_INSET }],
        { duration: 460, easing: "cubic-bezier(0.32, 0.72, 0, 1)" },
      );
    return () => {
      element.close();
      markReturn(opener);
    };
  }, []);
  return dialog;
}

type Move = "spin" | "swing";
/** Her choices and the way back, one gesture at a time. */
export function useDraft<Draft extends object>(
  start: () => Draft,
  onPut: () => void,
) {
  const [draft, setDraft] = useState(start);
  const [past, setPast] = useState<Draft[]>([]);
  const [how, setHow] = useState<Move>();
  const change = useRef<{ key: string; end?: ReturnType<typeof setTimeout> }>({
    key: "",
  });
  /** One gesture is one step back: a colour being dragged is not forty. */
  function put(patch: Partial<Draft>, move?: Move) {
    const key = Object.keys(patch).join();
    if (key !== change.current.key)
      setPast((list) => [...list.slice(-39), draft]);
    clearTimeout(change.current.end);
    const end = setTimeout(() => (change.current.key = ""), 900);
    change.current = { key, end };
    setDraft({ ...draft, ...patch });
    setHow(move);
    onPut();
  }
  function undo() {
    const before = past.at(-1);
    if (!before) return;
    change.current.key = "";
    setPast(past.slice(0, -1));
    setDraft(before);
    setHow("spin");
  }
  return { draft, past, how, put, undo };
}

/** Its pages, the arrows walking along them. */
export function Tabs<Tab extends string>({
  tabs,
  tab,
  onTab,
}: {
  tabs: Record<Tab, string>;
  tab: Tab;
  onTab: (tab: Tab) => void;
}) {
  const order = Object.keys(tabs) as Tab[];
  const walk = (event: KeyboardEvent<HTMLButtonElement>) => {
    const way = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!way) return;
    const to = (order.indexOf(tab) + way + order.length) % order.length;
    onTab(order[to]!);
    (event.currentTarget.parentElement!.children[to] as HTMLElement).focus();
  };
  return (
    <div role="tablist" aria-label="Réglages" className={styles.tabs}>
      {entries(tabs).map(([id, name]) => (
        <button
          key={id}
          type="button"
          role="tab"
          id={`card-tab-${id}`}
          aria-selected={tab === id}
          aria-controls="card-page"
          tabIndex={tab === id ? 0 : -1}
          onKeyDown={walk}
          onClick={({ currentTarget }) => {
            onTab(id);
            currentTarget.scrollIntoView?.({
              block: "nearest",
              inline: "center",
            });
          }}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

/** What both kinds of card have; `art`: her logo as shown, sent at the end. */
type Drafted = Omit<LoyaltyCardLook, "logo" | "layout"> & {
  layout: string;
  art?: Logo | undefined;
};
type Common = {
  draft: Drafted;
  put: (patch: Partial<Omit<Drafted, "layout">>, move?: Move) => void;
  look: Dressed;
  read: ReadLogo | undefined;
};

export function NamePage({
  draft,
  put,
  look,
  read,
  choose,
}: Common & { choose: (file: File | undefined) => Promise<void> }) {
  const { art } = draft;
  return (
    <>
      <div className={styles.pair}>
        {art ? (
          <>
            {read?.cut ? (
              <Choice
                on={art === read.cut}
                onClick={() =>
                  put({ art: art === read.cut ? read.whole : read.cut! })
                }
              >
                Retirer le fond
              </Choice>
            ) : null}
            <button
              type="button"
              onClick={() =>
                put({
                  art: undefined,
                  motif: draft.motif === "logo" ? "aucun" : draft.motif,
                })
              }
            >
              Enlever le logo
            </button>
          </>
        ) : (
          <label className={styles.field}>
            <span className="sr-only">Nom sur la carte</span>
            <input
              value={draft.name ?? ""}
              maxLength={28}
              autoComplete="off"
              placeholder={look.salon}
              onChange={({ target }) => put({ name: target.value || null })}
            />
          </label>
        )}
        <label className={styles.file}>
          {art ? "Changer" : "Mettre mon logo"}
          <input
            type="file"
            accept="image/*"
            onChange={({ target }) => {
              const file = target.files?.[0];
              void choose(file).then(() => (target.value = ""));
            }}
          />
        </label>
      </div>
      <Group label="Lettrage" className={styles.faces}>
        {entries(fonts).map(([id, [weight, family]]) => (
          <Choice
            key={id}
            on={draft.font === id}
            onClick={() => put({ font: id })}
          >
            <span style={{ fontFamily: family, fontWeight: weight }}>
              {id === "shoulders" ? look.salon.toUpperCase() : look.salon}
            </span>
          </Choice>
        ))}
      </Group>
      <Group label="Dorure">
        {foils.map(([id, name]) => (
          <Choice
            key={name}
            on={draft.metal === id}
            onClick={() =>
              put({ metal: id, gild: draft.gild && id !== null }, "swing")
            }
          >
            {id ? (
              <span className={styles.dot} style={{ background: foil(id) }} />
            ) : null}
            {name}
          </Choice>
        ))}
      </Group>
    </>
  );
}

export function ColoursPage({
  draft,
  put,
  read,
  wells,
  paint,
  children,
}: Common & {
  wells: readonly (readonly ["base" | "one" | "two" | "edge", string])[];
  paint: (trio: Trio) => void;
  children?: ReactNode;
}) {
  const wears = ([base, one, two]: Trio) =>
    draft.base === base && draft.one === one && draft.two === two;
  return (
    <>
      <Group label="Accords de couleurs">
        {[
          ...(read && draft.art
            ? read.colours.map(
                (trio, i) =>
                  [i ? "Ton logo, foncé" : "Ton logo, clair", trio] as const,
              )
            : []),
          ...entries<string, Trio>(harmonies),
        ].map(([name, trio]) => (
          <Choice key={name} on={wears(trio)} onClick={() => paint(trio)}>
            <span className={styles.trio}>
              {trio.map((colour) => (
                <i key={colour} style={{ background: colour }} />
              ))}
            </span>
            {name}
          </Choice>
        ))}
      </Group>
      <div className={`${styles.row} ${styles.wells}`}>
        {wells.map(([part, name]) => (
          <label key={part}>
            <input
              type="color"
              value={draft[part]}
              onChange={({ target }) =>
                put({ [part]: target.value.toLowerCase() })
              }
            />
            {name}
          </label>
        ))}
        {children}
      </div>
    </>
  );
}

export function MotifPage({ draft, put, look }: Common) {
  const { art } = draft;
  const arranged = draft.motif !== "aucun";
  const lettered = draft.motif === "lettre" || draft.layout === "embleme";
  return (
    <>
      <Group label="Motif" className={styles.motifs}>
        {entries(motifs)
          .filter(([id]) => id !== "logo" || art)
          .map(([id, name]) => (
            <Choice
              key={id}
              name={name}
              on={draft.motif === id}
              onClick={() =>
                put({
                  motif: id,
                  pattern:
                    draft.pattern === "aucun" && draft.layout !== "affiche"
                      ? "seme"
                      : draft.pattern,
                })
              }
            >
              {id === "aucun" ? "Aucun" : <MotifIcon look={look} id={id} />}
            </Choice>
          ))}
      </Group>
      {arranged ? (
        <Group label="Disposition du motif">
          {entries(patterns)
            .filter(([id]) => id !== "aucun" || draft.layout === "affiche")
            .map(([id, name]) => (
              <Choice
                key={id}
                on={draft.pattern === id}
                onClick={() => put({ pattern: id })}
              >
                {name}
              </Choice>
            ))}
        </Group>
      ) : null}
      {arranged || lettered ? (
        <Group label="Taille du motif">
          {lettered ? (
            <label className={`${styles.field} ${styles.letter}`}>
              <span className="sr-only">Tes lettres, trois au plus</span>
              <input
                value={draft.letter ?? ""}
                autoComplete="off"
                autoCapitalize="characters"
                placeholder={initial(look.salon)}
                onChange={({ target }) =>
                  put({ letter: atMost3(target.value) || null })
                }
              />
            </label>
          ) : null}
          {arranged
            ? (["Petit", "Moyen", "Grand"] as const).map((name, size) => (
                <Choice
                  key={name}
                  on={draft.size === size}
                  onClick={() => put({ size: size as Drafted["size"] })}
                >
                  {name}
                </Choice>
              ))
            : null}
          {arranged && draft.metal ? (
            <Choice
              on={draft.gild}
              onClick={() => put({ gild: !draft.gild }, "swing")}
            >
              Doré aussi
            </Choice>
          ) : null}
        </Group>
      ) : null}
    </>
  );
}

export function Group({
  label,
  className,
  children,
}: {
  label: string;
  className?: string | undefined;
  children: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`${styles.row} ${className ?? ""}`}
    >
      {children}
    </div>
  );
}

export function Choice({
  on,
  name,
  onClick,
  children,
}: {
  on: boolean;
  name?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  const button = useRef<HTMLButtonElement>(null);
  // Her present choice, in sight when its page opens.
  useEffect(() => {
    const element = button.current!;
    if (element.getAttribute("aria-pressed") === "true")
      element.scrollIntoView?.({ block: "nearest", inline: "center" });
  }, []);
  return (
    <button
      ref={button}
      type="button"
      aria-pressed={on}
      aria-label={name}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function MotifIcon({
  look,
  id,
}: {
  look: Dressed;
  id: LoyaltyCardLook["motif"];
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { base, one, two, font, letter, logo } = look;
  const latest = useRef(look);
  useEffect(() => {
    latest.current = look;
  });
  useEffect(() => {
    const tone = contrast(one, base) > 1.35 ? one : two;
    const draw = () => {
      if (canvas.current)
        drawMotif(canvas.current, latest.current, id, tone, base);
    };
    if (id === "lettre") void loadFaces({ font }, letter).then(draw);
    else draw();
  }, [id, base, one, two, font, letter, logo]);
  return <canvas ref={canvas} width={162} height={162} />;
}
