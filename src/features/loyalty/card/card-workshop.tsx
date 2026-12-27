"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { callAction } from "@/features/auth/client/call-action";
import { describeError } from "@/features/auth/client/error-copy";
import {
  FULL_INSET,
  insetOf,
  markReturn,
  triggerOf,
} from "@/features/experience/engine/origin";

import { useLoyaltyActions } from "../client/loyalty-actions";
import styles from "./card.module.css";
import type { LoyaltyCardDto } from "./data";
import type { LiveCard as Card, Tile } from "./live";
import { LiveCard } from "./live-card";
import { logoFile, readLogo, type ReadLogo } from "./logo";
import {
  contrast,
  drawMotif,
  fonts,
  harmonies,
  initial,
  layouts,
  loadFaces,
  matters,
  metals,
  mix,
  models,
  motifs,
  patterns,
  printed,
  type Holder,
  type Logo,
  type PrintedLook,
  type Trio,
} from "./print";
import type { LoyaltyCardLook } from "./schemas";

/** Her choices as she makes them; `art`: her logo as shown, sent at the end. */
type Draft = Omit<LoyaltyCardLook, "logo"> & { art?: Logo | undefined };

const tabs = {
  models: "Modèles",
  name: "Nom",
  colours: "Couleurs",
  motif: "Motif",
  matter: "Matière",
  layout: "Mise en page",
} as const;
type Tab = keyof typeof tabs;

const foils = [
  [null, "Sans dorure"],
  ["or", "Or"],
  ["argent", "Argent"],
  ["cuivre", "Cuivre"],
  ["rose", "Or rose"],
] as const;
const wells = [
  ["base", "Fond"],
  ["one", "Motif"],
  ["two", "Accent"],
  ["edge", "Tranche"],
] as const;
const entries = <K extends string, V>(record: Record<K, V>) =>
  Object.entries(record) as [K, V][];
const graphemes = new Intl.Segmenter("fr", { granularity: "grapheme" });
const atMost3 = (text: string) =>
  [...graphemes.segment(text)]
    .slice(0, 3)
    .map(({ segment }) => segment)
    .join("");

/**
 * The workshop, on a screen of its own: every choice is seen at once on her
 * own card, and nothing changes for her customers until she saves.
 */
export function CardWorkshop({
  business,
  saved,
  start,
  logo,
  holder,
  onSaved,
  onClose,
}: {
  business: { id: string; name: string };
  saved: LoyaltyCardDto;
  /** What it opens on: her card, or the example she was looking at. */
  start: LoyaltyCardLook;
  logo: Logo | undefined;
  holder: Holder;
  onSaved: (card: LoyaltyCardDto) => void;
  onClose: () => void;
}) {
  const { getLoyaltyCardAction, setLoyaltyCardAction, sendLoyaltyLogo } =
    useLoyaltyActions();
  const [draft, setDraft] = useState<Draft>(() => {
    const { logo: _id, ...look } = start;
    void _id;
    return { ...look, art: logo };
  });
  const [past, setPast] = useState<Draft[]>([]);
  const [how, setHow] = useState<"spin" | "swing">();
  const [tab, setTab] = useState<Tab>("models");
  const [big, setBig] = useState(false);
  const [rewarded, setRewarded] = useState(false);
  const [said, setSaid] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const [read, setRead] = useState<ReadLogo>();
  const version = useRef(saved.version);
  // The photos already sent: a logo is sent once, and only if she saves it.
  const [sent] = useState(
    () => new Map<Logo, string>(logo && start.logo ? [[logo, start.logo]] : []),
  );
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLElement>(null);
  const card = useRef<Card>(null);
  const change = useRef<{ key: string; end?: ReturnType<typeof setTimeout> }>({
    key: "",
  });

  const { art, ...rest } = draft;
  const look = printed({ ...rest, logo: null }, business.name, art);
  const untouched = past.length === 0 && saved.look !== null;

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

  /** One gesture is one step back: a colour being dragged is not forty. */
  function put(patch: Partial<Draft>, move?: "spin" | "swing") {
    const key = Object.keys(patch).join();
    if (key !== change.current.key)
      setPast((list) => [...list.slice(-39), draft]);
    clearTimeout(change.current.end);
    const end = setTimeout(() => (change.current.key = ""), 900);
    change.current = { key, end };
    setDraft({ ...draft, ...patch });
    setHow(move);
    setProblem("");
  }
  function undo() {
    const before = past.at(-1);
    if (!before) return;
    change.current.key = "";
    setPast(past.slice(0, -1));
    setDraft(before);
    setHow("spin");
  }
  function leave() {
    if (saving) return;
    if (past.length && !leaving) {
      setBig(false);
      return setLeaving(true);
    }
    onClose();
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    setProblem("");
    setLeaving(false);
    try {
      let logoId: string | null = null;
      if (art) {
        const known = sent.get(art);
        if (known) logoId = known;
        else {
          const result = await sendLoyaltyLogo(
            business.id,
            await logoFile(art as HTMLCanvasElement),
          );
          if (!result.ok)
            return setProblem(
              `${describeError(result.error).title}. Ton logo n’est pas parti : ta carte n’est pas enregistrée.`,
            );
          logoId = result.data.id;
          sent.set(art, logoId);
        }
      }
      const result = await callAction(() =>
        setLoyaltyCardAction({
          look: {
            ...rest,
            name: rest.name?.trim() || null,
            letter: rest.letter?.trim() || null,
            logo: logoId,
          },
          expectedVersion: version.current,
        }),
      );
      if (result.ok) {
        onSaved(result.data);
        return onClose();
      }
      if (result.error.code === "version_conflict") {
        const now = await callAction(() => getLoyaltyCardAction());
        if (now.ok) version.current = now.data.version;
        return setProblem(
          "Ta carte a été changée ailleurs entre-temps. Enregistre encore une fois pour la remplacer par celle-ci.",
        );
      }
      if (result.error.code === "site_asset_unavailable" && art) {
        sent.delete(art);
        return setProblem(
          "Ton logo n’est plus dans tes photos. Remets-le, puis enregistre.",
        );
      }
      setProblem(
        `${describeError(result.error).title}. Ta carte n’est peut-être pas enregistrée : essaie encore.`,
      );
    } catch {
      setProblem("Ton logo n’a pas pu être préparé. Essaie en PNG ou en JPG.");
    } finally {
      setSaving(false);
    }
  }

  async function choose(file: File | undefined) {
    if (!file) return;
    try {
      const logo = await readLogo(file);
      setRead(logo);
      put({ art: logo.cut ?? logo.whole });
    } catch {
      setProblem("Cette image ne s’ouvre pas. Essaie en PNG ou en JPG.");
    }
  }

  // The card stays in the middle of what the panel leaves.
  useEffect(() => {
    card.current?.place();
  }, [tab, big, leaving, problem]);

  const tiles = useRef(new Map<string, HTMLCanvasElement>());
  const key = JSON.stringify([tab, look.salon, look.letter, rest]);
  const now = useRef({ look, tab });
  useEffect(() => {
    now.current = { look, tab };
  });
  // Real renders of her own card, once her hand has paused.
  useEffect(() => {
    const { look, tab } = now.current;
    const list = tilesOf(tab, look, tiles.current);
    if (!list.length) return;
    let gone = false;
    const pause = setTimeout(async () => {
      await Promise.all(
        list.map((tile) =>
          loadFaces(tile.look, tile.look.salon + tile.look.letter),
        ),
      );
      if (!gone) card.current?.tiles(list);
    }, 220);
    return () => {
      gone = true;
      clearTimeout(pause);
      card.current?.tiles([]);
    };
  }, [key, art]);

  const pickTile = (id: string) => (canvas: HTMLCanvasElement | null) => {
    if (canvas) tiles.current.set(id, canvas);
    else tiles.current.delete(id);
  };
  const paint = ([base, one, two]: Trio) => put({ base, one, two, edge: two });
  const wears = ([base, one, two]: Trio) =>
    draft.base === base && draft.one === one && draft.two === two;
  const next = holder.rewards.find(({ cost }) => cost > holder.balance);
  const arranged = draft.motif !== "aucun";
  const lettered = draft.motif === "lettre" || draft.layout === "embleme";

  const pages: Record<Tab, () => ReactNode> = {
    models: () => (
      <div className={`${styles.row} ${styles.tiles}`}>
        {entries(models).map(([name, model]) => (
          <Choice
            key={name}
            on={entries(model).every(([part, value]) => draft[part] === value)}
            onClick={() => put(model, "spin")}
          >
            <canvas ref={pickTile(name)} width={230} height={345} />
            {name}
          </Choice>
        ))}
      </div>
    ),
    name: () => (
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
    ),
    colours: () => (
      <>
        <Group label="Accords de couleurs">
          {[
            ...(read && art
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
        </div>
      </>
    ),
    motif: () => (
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
                    onClick={() => put({ size: size as Draft["size"] })}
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
    ),
    matter: () => (
      <div className={`${styles.row} ${styles.tiles} ${styles.matters}`}>
        {entries(matters).map(([id, name]) => (
          <Choice
            key={id}
            on={draft.matter === id}
            onClick={() => put({ matter: id }, "swing")}
          >
            <canvas ref={pickTile(id)} width={260} height={320} />
            {name}
          </Choice>
        ))}
      </div>
    ),
    layout: () => (
      <div className={`${styles.row} ${styles.tiles}`}>
        {entries(layouts).map(([id, name]) => (
          <Choice
            key={id}
            on={draft.layout === id}
            onClick={() =>
              put({
                layout: id,
                pattern:
                  draft.pattern === "aucun" && arranged && id !== "affiche"
                    ? "seme"
                    : draft.pattern,
              })
            }
          >
            <canvas ref={pickTile(id)} width={230} height={345} />
            {name}
          </Choice>
        ))}
      </div>
    ),
  };

  const order = Object.keys(tabs) as Tab[];
  const walk = (event: KeyboardEvent<HTMLButtonElement>) => {
    const way = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!way) return;
    const to = (order.indexOf(tab) + way + order.length) % order.length;
    setTab(order[to]!);
    (event.currentTarget.parentElement!.children[to] as HTMLElement).focus();
  };

  return (
    <dialog
      ref={dialog}
      aria-label="Personnaliser ta carte de fidélité"
      className={styles.workshop}
      data-big={big || undefined}
      onCancel={(event) => {
        // A file window that is closed also says « cancel » here.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        leave();
      }}
    >
      <LiveCard
        look={look}
        holder={holder}
        how={how}
        full
        onCard={(live) => (card.current = live)}
        free={(box) => {
          const wide = box.clientWidth >= 900;
          const right = wide && !big ? 516 : 0;
          const bottom = big
            ? 100
            : wide
              ? 44
              : (panel.current?.offsetHeight ?? 0) + 12;
          return {
            x: 0,
            y: 56,
            width: box.clientWidth - right,
            height: box.clientHeight - 56 - bottom,
          };
        }}
      >
        <div className={styles.top}>
          <button type="button" onClick={leave}>
            Fermer
          </button>
          <button type="button" disabled={!past.length} onClick={undo}>
            Annuler
          </button>
          <button
            type="button"
            aria-pressed={big}
            onClick={() => {
              setBig(!big);
              setSaid("");
              if (rewarded) void card.current?.print(look, holder);
              setRewarded(false);
            }}
          >
            {big ? "Régler" : "En grand"}
          </button>
          <button
            type="button"
            className={styles.save}
            disabled={saving || untouched}
            onClick={() => void save()}
          >
            {saving ? "Un instant…" : "Enregistrer"}
          </button>
        </div>
        <p role="status" className={styles.said}>
          {said}
        </p>
        {big && next ? (
          <div className={styles.play}>
            <button
              type="button"
              onClick={() => {
                if (rewarded) {
                  setSaid("");
                  setRewarded(false);
                  return void card.current?.print(look, holder);
                }
                card.current?.visit(next.cost, () => {
                  setSaid(`« ${next.name} » est à vous`);
                  setRewarded(true);
                });
              }}
            >
              {rewarded ? "Recommencer" : "Simuler un passage"}
            </button>
          </div>
        ) : null}
      </LiveCard>
      <section
        ref={panel}
        aria-label="Réglages de la carte"
        className={styles.panel}
        data-away={big || undefined}
      >
        {leaving ? (
          <div role="alert" className={styles.note}>
            <p>Tes changements ne sont pas enregistrés.</p>
            <button type="button" onClick={() => setLeaving(false)}>
              Continuer
            </button>
            <button type="button" onClick={onClose}>
              Quitter sans garder
            </button>
          </div>
        ) : problem ? (
          <div role="alert" className={styles.note}>
            <p>{problem}</p>
          </div>
        ) : null}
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
                setTab(id);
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
        <div
          key={tab}
          id="card-page"
          role="tabpanel"
          aria-labelledby={`card-tab-${tab}`}
          className={styles.page}
        >
          {pages[tab]()}
        </div>
      </section>
    </dialog>
  );
}

const foil = (id: NonNullable<LoyaltyCardLook["metal"]>) =>
  `linear-gradient(135deg,#fff,${metals[id]} 42%,${mix(metals[id], "#000000", 0.35)} 60%,${metals[id]} 80%)`;

function tilesOf(
  tab: Tab,
  look: PrintedLook,
  canvases: Map<string, HTMLCanvasElement>,
): Tile[] {
  const pose = { rx: 0.1, ry: 0.32 };
  const each = <K extends string, V>(
    record: Record<K, V>,
    make: (id: K, value: V, i: number) => Omit<Tile, "canvas">,
  ) =>
    entries(record).flatMap(([id, value], i) => {
      const canvas = canvases.get(id);
      return canvas ? [{ canvas, ...make(id, value, i) }] : [];
    });
  if (tab === "models")
    return each(models, (_, model) => ({ look: { ...look, ...model }, pose }));
  if (tab === "layout")
    return each(layouts, (layout) => ({ look: { ...look, layout }, pose }));
  if (tab === "matter")
    return each(matters, (matter, _, i) => ({
      look: { ...look, matter },
      pose: { rx: 0.22, ry: 0.3 },
      zoom: 1.55,
      same: i > 0,
    }));
  return [];
}

function Group({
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

function Choice({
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

function MotifIcon({
  look,
  id,
}: {
  look: PrintedLook;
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
