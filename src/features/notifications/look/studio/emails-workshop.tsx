"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

import { callAction, type UiError } from "@/features/auth/client/call-action";
import { describeError } from "@/features/auth/client/error-copy";
import cardStyles from "@/features/loyalty/card/card.module.css";
import {
  logoFile,
  readLogo,
  type ReadLogo,
} from "@/features/loyalty/card/logo";
import {
  Choice,
  ColoursPage,
  entries,
  MotifPage,
  NamePage,
  Tabs,
  useDraft,
  useOpening,
} from "@/features/loyalty/card/pages";
import {
  fonts,
  harmonies,
  loadFaces,
  matters,
  metals,
  motifs,
  patterns,
  room,
  type Logo,
} from "@/features/loyalty/card/print";
import type { LoyaltyCardLook } from "@/features/loyalty/card/schemas";
import { useLoyaltyActions } from "@/features/loyalty/client/loyalty-actions";
import { useReducedMotion } from "@/lib/hooks/use-reduced-motion";
import { cn } from "@/lib/cn";

import { BASE_PHRASES, type Phrase } from "../../templates/customer";
import type { EmailLookDto } from "../data";
import {
  emailLookSchema,
  type EmailImageKind,
  type EmailLook,
} from "../schemas";
import {
  canvasOf,
  cartonLayouts,
  cartonModels,
  cartonOf,
  drawBadge,
  drawFrieze,
  drawPaper,
  noImages,
  type Carton,
} from "./carton";
import styles from "./emails.module.css";
import { createLiveCarton, type LiveCarton } from "./live-carton";
import { useEmailLookActions } from "./look-actions";
import { LIVE, MailFrame } from "./mail-frame";
import { Kinds } from "./mail-kinds";
import { makePictures } from "./pictures";
import { mailNames, sampleEmail } from "./sample";

/** Her choices side by side; `art`: her logo as shown, sent at the end. */
type Draft = Omit<EmailLook["card"], "logo"> &
  Omit<EmailLook, "v" | "card" | "images"> & { art?: Logo | undefined };
type Images = EmailLook["images"];

const tabs = {
  models: "Modèles",
  name: "Nom",
  colours: "Couleurs",
  motif: "Motifs",
  matter: "Matière",
  layout: "Page",
  words: "Tes mots",
} as const;
type Tab = keyof typeof tabs;

const wells = [
  ["base", "Carte"],
  ["one", "Motif"],
  ["two", "Accent"],
  ["edge", "Tranche"],
] as const;
const mailStyles = { billet: "Billet", affiche: "Affiche", lettre: "Lettre" };

function lookOf(draft: Draft, logo: string | null, images: Images): EmailLook {
  const { art: _art, ...rest } = draft;
  void _art;
  const { background, patternedBackground, line, style, showCard } = rest;
  const { signature, phrases, ...card } = rest;
  return {
    v: 1,
    card: {
      ...{ v: card.v, name: card.name, letter: card.letter, logo },
      ...{ matter: card.matter, layout: card.layout, font: card.font },
      ...{ base: card.base, one: card.one, two: card.two, edge: card.edge },
      ...{ metal: card.metal, gild: card.gild, motif: card.motif },
      ...{ pattern: card.pattern, size: card.size },
    },
    ...{ background, patternedBackground, line, style, showCard },
    ...{ signature, phrases, images },
  };
}
function draftOf(look: EmailLook, art?: Logo): Draft {
  const { card, images: _images, v: _v, ...rest } = look;
  void [_images, _v];
  const { logo: _logo, ...own } = card;
  void _logo;
  return { ...own, ...rest, art };
}

/** What the pictures are made from: the rest changes without them. */
// shortcut: the business's own name is not in it, so a business renamed keeps
// its old name on the card until the look changes; upgrade when one is renamed.
const picturedBy = ({ card, line, background, ...look }: EmailLook) =>
  JSON.stringify([card, line, background, look.patternedBackground]) +
  look.showCard;

const any = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]!;

/**
 * Her emails' workshop: the real email under her eyes, her card alive in it.
 * Nothing changes for her customers until she saves.
 */
export function EmailsWorkshop({
  business,
  today,
  saved,
  start,
  logo,
  loyalty,
  onSaved,
  onClose,
}: {
  business: { id: string; name: string; slug: string };
  /** Her own date, "YYYY-MM-DD". */
  today: string;
  saved: EmailLookDto;
  start: EmailLook;
  logo: Logo | undefined;
  /** Her loyalty card, to begin from. */
  loyalty: { look: LoyaltyCardLook; logo: Logo | undefined } | undefined;
  onSaved: (saved: EmailLookDto) => void;
  onClose: () => void;
}) {
  const { getEmailLookAction, setEmailLookAction, sendEmailImage } =
    useEmailLookActions();
  const { sendLoyaltyLogo } = useLoyaltyActions();
  const [problem, setProblem] = useState("");
  const { draft, past, put, undo } = useDraft<Draft>(
    () => draftOf(start, logo),
    () => setProblem(""),
  );
  const [tab, setTab] = useState<Tab>("models");
  const [kind, setKind] = useState<Phrase>("confirmation");
  const [wide, setWide] = useState(false);
  const [big, setBig] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [saving, setSaving] = useState("");
  const [read, setRead] = useState<ReadLogo>();
  const still = useReducedMotion();
  const dialog = useOpening();
  const version = useRef(saved.version);
  const live = useRef<LiveCarton>(null);
  const tiles = useRef(new Map<string, HTMLCanvasElement>());
  // What was already sent is not sent again: her logo, and the last pictures.
  const [sent] = useState(
    () =>
      new Map<Logo, string>([
        ...(logo && start.card.logo ? [[logo, start.card.logo] as const] : []),
        ...(loyalty?.logo && loyalty.look.logo
          ? [[loyalty.logo, loyalty.look.logo] as const]
          : []),
      ]),
  );
  const made = useRef({
    by: saved.look && picturedBy(saved.look),
    images: saved.look?.images ?? noImages,
  });

  const { art, phrases } = draft;
  const key = JSON.stringify({ ...draft, art: undefined });
  const carton = useMemo(
    () =>
      cartonOf(
        lookOf({ ...JSON.parse(key), art } as Draft, null, noImages),
        business.name,
        art,
      ),
    [key, art, business.name],
  );

  /* Her card and her patterns, as she makes them. */
  useEffect(() => {
    const own = createLiveCarton(still);
    live.current = own;
    return () => {
      live.current = null;
      own?.end();
    };
  }, [still]);
  useEffect(() => {
    live.current?.wear(carton);
  }, [carton, still]);
  const [painted, setPainted] = useState<Partial<Images>>({});
  useEffect(() => {
    let gone = false;
    const pause = setTimeout(async () => {
      await loadFaces(carton, carton.letter);
      if (gone) return;
      const url = (
        width: number,
        height: number,
        draw: (look: Carton, canvas: HTMLCanvasElement) => void,
      ) => {
        const canvas = canvasOf(width, height);
        draw(carton, canvas);
        return canvas.toDataURL();
      };
      setPainted({
        frieze: url(1200, 190, drawFrieze),
        motif: url(120, 120, drawBadge),
        background: url(240, 240, drawPaper),
      });
    }, 140);
    return () => {
      gone = true;
      clearTimeout(pause);
    };
  }, [carton]);

  const { html, subject } = useMemo(() => {
    const look = lookOf(JSON.parse(key) as Draft, null, {
      ...noImages,
      ...painted,
      cardGif: LIVE,
      still: LIVE,
    });
    return sampleEmail(
      kind,
      business,
      {
        ...look,
        // An emptied phrase is the base one again.
        phrases: Object.fromEntries(
          entries(look.phrases).map(([id, words]) => [
            id,
            words?.trim() || null,
          ]),
        ) as EmailLook["phrases"],
      },
      today,
    );
  }, [key, painted, kind, business, today]);
  const onCard = useCallback(
    (canvas: HTMLCanvasElement | undefined) =>
      live.current?.show(canvas, kind === "cancelled"),
    [kind],
  );

  // Real renders on the buttons, once her hand has paused.
  useEffect(() => {
    const pause = setTimeout(() => {
      const list = tilesOf(tab, carton).flatMap(([id, look]) => {
        const canvas = tiles.current.get(id);
        return canvas ? [{ canvas, look }] : [];
      });
      live.current?.tiles(list);
    }, 220);
    return () => {
      clearTimeout(pause);
      live.current?.tiles([]);
    };
  }, [tab, carton, still]);

  function leave() {
    if (saving) return;
    if (past.length && !leaving) {
      setBig(false);
      return setLeaving(true);
    }
    onClose();
  }

  async function choose(file: File | undefined) {
    if (!file) return;
    try {
      const logo = await readLogo(file);
      setRead(logo);
      put({
        art: logo.cut ?? logo.whole,
        motif: "logo",
        pattern: draft.pattern === "aucun" ? "toile" : draft.pattern,
      });
    } catch {
      setProblem("Cette image ne s’ouvre pas. Essaie en PNG ou en JPG.");
    }
  }

  const failed = (error: UiError, what: string) =>
    setProblem(`${describeError(error).title}. ${what}`);

  async function save() {
    if (saving) return;
    // Before a single picture is made: what she wrote can be sent.
    const plain = emailLookSchema.safeParse(lookOf(draft, null, noImages));
    if (!plain.success) {
      const { path, message } = plain.error.issues[0]!;
      if (path[0] === "phrases") setKind(path[1] as Phrase);
      setTab(path[0] === "card" ? "name" : "words");
      setBig(false);
      return setProblem(message);
    }
    setProblem("");
    setLeaving(false);
    setSaving("Un instant…");
    try {
      let logoId: string | null = null;
      if (art) {
        logoId = sent.get(art) ?? null;
        if (!logoId) {
          const result = await sendLoyaltyLogo(
            business.id,
            await logoFile(art as HTMLCanvasElement),
          );
          if (!result.ok)
            return failed(
              result.error,
              "Ton logo n’est pas parti : tes e-mails n’ont pas changé.",
            );
          logoId = result.data.id;
          sent.set(art, logoId);
        }
      }
      const own = { ...plain.data, card: { ...plain.data.card, logo: logoId } };
      const by = picturedBy(own);
      if (made.current.by !== by) {
        setSaving("Tes images…");
        const wanted = {
          card: own.showCard,
          paper: own.patternedBackground,
        };
        const pictures = await (live.current
          ? live.current.borrow(carton, (stage) =>
              makePictures(stage, carton, wanted),
            )
          : makePictures(null, carton, wanted));
        const images = { ...noImages };
        const answers = await Promise.all(
          entries(pictures as Record<EmailImageKind, Blob>).map(
            async ([id, file]) => [id, await sendEmailImage(id, file)] as const,
          ),
        );
        for (const [id, answer] of answers) {
          if (!answer.ok)
            return failed(
              answer.error,
              "Une image n’est pas partie : tes e-mails n’ont pas changé.",
            );
          images[id] = answer.data.id;
        }
        made.current = { by, images };
      }
      const result = await callAction(() =>
        setEmailLookAction({
          look: { ...own, images: made.current.images },
          expectedVersion: version.current,
        }),
      );
      if (result.ok) {
        onSaved(result.data);
        return onClose();
      }
      const { code } = result.error;
      if (code === "version_conflict") {
        const now = await callAction(() => getEmailLookAction());
        if (now.ok) version.current = now.data.version;
        return setProblem(
          "Tes e-mails ont été changés ailleurs entre-temps. Enregistre encore une fois pour les remplacer par ceux-ci.",
        );
      }
      if (code === "site_asset_unavailable" && art) {
        sent.delete(art);
        return setProblem(
          "Ton logo n’est plus dans tes photos. Remets-le, puis enregistre.",
        );
      }
      if (code === "email_image_unavailable") {
        made.current.by = null;
        return setProblem(
          "Tes images ont expiré entre-temps. Enregistre encore une fois : elles seront refaites.",
        );
      }
      failed(
        result.error,
        "Tes e-mails n’ont peut-être pas changé : essaie encore.",
      );
    } catch {
      setProblem(
        "Tes images n’ont pas pu être préparées sur cet appareil. Essaie encore, ou depuis un autre.",
      );
    } finally {
      setSaving("");
    }
  }

  const surprise = () => {
    const [base, one, two] = any(Object.values(harmonies));
    const metal = any([null, null, ...entries(metals).map(([id]) => id)]);
    const shapes = entries(motifs)
      .map(([id]) => id)
      .filter((id) => id !== "aucun" && (id !== "logo" || art));
    put({
      ...{ base, one, two, edge: two, background: two, metal },
      gild: !!metal && Math.random() < 0.5,
      matter: any(entries(matters))[0],
      layout: any(entries(cartonLayouts))[0],
      font: any(entries(fonts))[0],
      motif: Math.random() < 0.4 ? (art ? "logo" : "lettre") : any(shapes),
      pattern: any(entries(patterns).filter(([id]) => id !== "aucun"))[0],
      size: any([0, 1, 2] as const),
      style: any(entries(mailStyles))[0],
      patternedBackground: Math.random() < 0.4,
    });
  };
  const fromLoyalty = ({ look, logo }: NonNullable<typeof loyalty>) => {
    const { logo: _id, layout, ...own } = look;
    void _id;
    put({
      ...own,
      layout: layout === "discret" ? "centre" : layout,
      background: look.two,
      art: logo,
    });
  };

  const tile = (
    id: string,
    name: string,
    on: boolean,
    patch: Partial<Draft>,
  ) => (
    <Choice key={id} on={on} onClick={() => put(patch)}>
      <canvas
        ref={(canvas) => {
          if (canvas) tiles.current.set(id, canvas);
          else tiles.current.delete(id);
        }}
        width={252}
        height={180}
      />
      {name}
    </Choice>
  );
  const row = cn(cardStyles.row, styles.row);
  const tileRow = cn(row, cardStyles.tiles, styles.tiles);
  const common = { draft, put, look: carton, read };
  const words = phrases[kind] ?? BASE_PHRASES[kind];

  const pages: Record<Tab, () => ReactNode> = {
    models: () => (
      <>
        <div className={row}>
          {loyalty ? (
            <button type="button" onClick={() => fromLoyalty(loyalty)}>
              Comme ma carte de fidélité
            </button>
          ) : null}
          <button type="button" onClick={surprise}>
            Surprends-moi
          </button>
        </div>
        <div className={tileRow}>
          {entries(cartonModels).map(([name, model]) =>
            tile(
              name,
              name,
              entries(model).every(([part, value]) => draft[part] === value),
              model,
            ),
          )}
        </div>
      </>
    ),
    name: () => <NamePage {...common} choose={choose} />,
    colours: () => (
      <ColoursPage
        {...common}
        wells={wells}
        paint={([base, one, two]) =>
          put({ base, one, two, edge: two, background: two })
        }
      >
        <label>
          <input
            type="color"
            value={draft.background}
            onChange={({ target }) =>
              put({ background: target.value.toLowerCase() })
            }
          />
          Derrière
        </label>
      </ColoursPage>
    ),
    motif: () => <MotifPage {...common} />,
    matter: () => (
      <div className={tileRow}>
        {entries(matters).map(([id, name]) =>
          tile(id, name, draft.matter === id, { matter: id }),
        )}
      </div>
    ),
    layout: () => (
      <>
        <div className={row}>
          <Choice
            on={draft.showCard}
            onClick={() => put({ showCard: !draft.showCard })}
          >
            Avec la carte
          </Choice>
          <Choice
            on={draft.patternedBackground}
            onClick={() =>
              put({ patternedBackground: !draft.patternedBackground })
            }
          >
            Motifs autour
          </Choice>
          {entries(mailStyles).map(([id, name]) => (
            <Choice
              key={id}
              on={draft.style === id}
              onClick={() => put({ style: id })}
            >
              {name}
            </Choice>
          ))}
        </div>
        {draft.showCard ? (
          <div className={tileRow}>
            {entries(cartonLayouts).map(([id, name]) =>
              tile(id, name, draft.layout === id, { layout: id }),
            )}
          </div>
        ) : (
          <p className="px-4 text-[14.5px] text-ink-soft">
            Sans la carte, ton motif et ton nom ouvrent l’e-mail.
          </p>
        )}
      </>
    ),
    words: () => (
      <div className={styles.words}>
        <label>
          <span className="sr-only">
            Ta phrase dans l’e-mail « {mailNames[kind]} »
          </span>
          <textarea
            value={words}
            maxLength={200}
            onChange={({ target }) =>
              put({
                phrases: {
                  ...phrases,
                  [kind]: target.value.replace(/\n/g, " "),
                },
              })
            }
          />
        </label>
        <div>
          <span className={styles.count}>
            {mailNames[kind]} · {words.length} / 200
          </span>
          {phrases[kind] === null ? null : (
            <button
              type="button"
              onClick={() => put({ phrases: { ...phrases, [kind]: null } })}
            >
              Phrase de base
            </button>
          )}
        </div>
        <div>
          <label>
            <span className="sr-only">Signé par</span>
            <input
              value={draft.signature ?? ""}
              maxLength={24}
              autoComplete="off"
              placeholder="Signé par…"
              onChange={({ target }) =>
                put({ signature: target.value || null })
              }
            />
          </label>
          <label>
            <span className="sr-only">Petite ligne sur la carte</span>
            <input
              value={draft.line ?? ""}
              maxLength={34}
              autoComplete="off"
              placeholder="Petite ligne sur la carte"
              onChange={({ target }) => put({ line: target.value || null })}
            />
          </label>
        </div>
      </div>
    ),
  };

  const around = room({ ...carton, layout: "centre" });
  return (
    <dialog
      ref={dialog}
      aria-label="Personnaliser tes e-mails"
      className={cn(cardStyles.workshop, styles.workshop)}
      data-big={big || undefined}
      data-screen={wide ? "wide" : undefined}
      style={
        { "--field": around.field, "--on-field": around.ink } as CSSProperties
      }
      onCancel={(event) => {
        // A file window that is closed also says « cancel » here.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        leave();
      }}
    >
      <div className={cn(cardStyles.top, styles.top)}>
        <button type="button" onClick={leave}>
          Fermer
        </button>
        <button type="button" disabled={!past.length} onClick={undo}>
          Annuler
        </button>
        <button type="button" aria-pressed={big} onClick={() => setBig(!big)}>
          {big ? "Régler" : "En grand"}
        </button>
        <button
          type="button"
          className={cardStyles.save}
          disabled={!!saving || (!past.length && saved.look !== null)}
          onClick={() => void save()}
        >
          {saving || "Enregistrer"}
        </button>
      </div>
      <div className={styles.view}>
        <Kinds kind={kind} onKind={setKind}>
          <button
            type="button"
            className={styles.screen}
            aria-pressed={wide}
            onClick={() => setWide(!wide)}
          >
            Sur ordinateur
          </button>
        </Kinds>
        <MailFrame
          html={html}
          title={subject}
          onCard={onCard}
          className={styles.mail}
        />
      </div>
      <section
        aria-label="Réglages des e-mails"
        className={cn(cardStyles.panel, styles.panel)}
        data-away={big || undefined}
      >
        {leaving ? (
          <div role="alert" className={cardStyles.note}>
            <p>Tes changements ne sont pas enregistrés.</p>
            <button type="button" onClick={() => setLeaving(false)}>
              Continuer
            </button>
            <button type="button" onClick={onClose}>
              Quitter sans garder
            </button>
          </div>
        ) : problem ? (
          <div role="alert" className={cardStyles.note}>
            <p>{problem}</p>
          </div>
        ) : null}
        <Tabs tabs={tabs} tab={tab} onTab={setTab} />
        <div
          key={tab}
          id="card-page"
          role="tabpanel"
          aria-labelledby={`card-tab-${tab}`}
          className={cardStyles.page}
        >
          {pages[tab]()}
        </div>
      </section>
    </dialog>
  );
}

function tilesOf(tab: Tab, look: Carton): [string, Carton][] {
  if (tab === "models")
    return entries(cartonModels).map(([id, model]) => [
      id,
      { ...look, ...model },
    ]);
  if (tab === "matter")
    return entries(matters).map(([matter]) => [matter, { ...look, matter }]);
  if (tab === "layout")
    return entries(cartonLayouts).map(([layout]) => [
      layout,
      { ...look, layout },
    ]);
  return [];
}
