"use client";

import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { callAction } from "@/features/auth/client/call-action";
import { describeError } from "@/features/auth/client/error-copy";
import { useLoyaltyActions } from "../client/loyalty-actions";
import styles from "./card.module.css";
import type { LoyaltyCardDto } from "./data";
import type { LiveCard as Card, Tile } from "./live";
import { LiveCard } from "./live-card";
import { logoFile, readLogo, type ReadLogo } from "./logo";
import {
  layouts,
  loadFaces,
  matters,
  models,
  printed,
  type Holder,
  type Logo,
  type PrintedLook,
} from "./print";
import {
  Choice,
  ColoursPage,
  entries,
  MotifPage,
  NamePage,
  Tabs,
  useDraft,
  useOpening,
} from "./pages";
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

const wells = [
  ["base", "Fond"],
  ["one", "Motif"],
  ["two", "Accent"],
  ["edge", "Tranche"],
] as const;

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
  const [problem, setProblem] = useState("");
  const { draft, past, how, put, undo } = useDraft<Draft>(
    () => {
      const { logo: _id, ...look } = start;
      void _id;
      return { ...look, art: logo };
    },
    () => setProblem(""),
  );
  const [tab, setTab] = useState<Tab>("models");
  const [big, setBig] = useState(false);
  const [rewarded, setRewarded] = useState(false);
  const [said, setSaid] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [read, setRead] = useState<ReadLogo>();
  const version = useRef(saved.version);
  // The photos already sent: a logo is sent once, and only if she saves it.
  const [sent] = useState(
    () => new Map<Logo, string>(logo && start.logo ? [[logo, start.logo]] : []),
  );
  const dialog = useOpening();
  const panel = useRef<HTMLElement>(null);
  const card = useRef<Card>(null);

  const { art, ...rest } = draft;
  const look = printed({ ...rest, logo: null }, business.name, art);
  const untouched = past.length === 0 && saved.look !== null;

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
  const next = holder.rewards.find(({ cost }) => cost > holder.balance);

  const common = { draft, put, look, read };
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
    name: () => <NamePage {...common} choose={choose} />,
    colours: () => (
      <ColoursPage
        {...common}
        wells={wells}
        paint={([base, one, two]) => put({ base, one, two, edge: two })}
      />
    ),
    motif: () => <MotifPage {...common} />,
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
                  draft.pattern === "aucun" &&
                  draft.motif !== "aucun" &&
                  id !== "affiche"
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
        <Tabs tabs={tabs} tab={tab} onTab={setTab} />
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
