"use client";

import { useClientWords } from "@/features/experience/studio/wording";
import { ClientNameTransition } from "@/features/dashboard/route-continuity";

import Link from "next/link";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  MailIcon,
  MessageIcon,
  PhoneIcon,
  PlusIcon,
} from "@/components/ui/icons";
import { slideClass } from "@/components/ui/motion";
import { Notice } from "@/components/ui/notice";
import { formatDayMonth } from "@/features/agenda/client/dates";
import { formatPrice } from "@/features/agenda/client/money";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { useClientActions } from "@/features/crm/client/client-actions";
import type {
  AppointmentSummaryDto,
  ClientNoteDto,
  ClientProfileDto,
  ClientTimelineEvent,
  ClientRecordDto,
  UpdateClientResultDto,
} from "@/features/crm/types";
import { ClientHubAccess } from "@/features/client-hub/components/client-hub-access";
import { ClientDataExport } from "@/features/crm/components/client-data-export";
import {
  ClientLoyalty,
  type LoyaltyVisit,
} from "@/features/loyalty/components/client-loyalty";
import { cn } from "@/lib/cn";
import { useMediaQuery } from "@/lib/hooks/use-media-query";

import { appendUnique, directoryKeyFor } from "../client/directory-state";
import {
  agendaDayHref,
  dayAndTime,
  dayMonthYear,
  longDate,
  monthAndYear,
  shortDate,
  timeLabel,
} from "../client/format";
import {
  agoLabel,
  aheadLabel,
  everyLabel,
  rhythmOf,
  type Rhythm,
} from "../client/rhythm";
import { CrmError } from "./crm-error";
import { PhoneSuggestion } from "./phone-suggestion";
import { EditClientSheet } from "./edit-client";
import {
  DeleteNoteDialog,
  DossierNotes,
  NoteComposerSheet,
  NoteEditorSheet,
  useNotesList,
  type NoteChange,
  type NotesListState,
} from "./notes";
import { Timeline, type NoteHandlers } from "./timeline";

const TIMELINE_PAGE = 20;
const DIRECTORY = "/app/clients";

const noSubscription = () => () => {};

/** Back to the list as it was (search, filter, sort), when known, for her. */
function savedDirectory(key: string) {
  try {
    const saved = window.sessionStorage.getItem(key);
    return saved?.startsWith(DIRECTORY) ? saved : DIRECTORY;
  } catch {
    return DIRECTORY; // storage unavailable
  }
}

type Load<T> =
  | { status: "loading" }
  | { status: "ready"; data: T }
  | { status: "error"; error: UiError };

export type TimelineState = {
  /** The latest read of the first page: in progress, done or failed. */
  status: "loading" | "ready" | "error";
  /**
   * One coherent sequence: a first page and the older pages read after it,
   * all in the same time zone. Kept while it is re-read or if that fails.
   */
  events: ClientTimelineEvent[];
  /** Time zone of `events`, as returned with them (null before any). */
  timezone: string | null;
  nextCursor: string | null;
  error: UiError | null;
  /** "Afficher plus ancien" in progress, or its failure. */
  more: "idle" | "loading" | UiError;
  /** Pages shown so far (1 after the first read). */
  pages: number;
};

const isCursorError = (error: UiError) =>
  error.code === "validation_error" && Boolean(error.fieldErrors?.cursor);

/**
 * A customer's relationship profile: who she is, her next appointment, her
 * history (the timeline, at the centre) and what is durably known about her
 * (the dossier). Profile and first timeline page load in parallel; each
 * zone fails and retries on its own.
 *
 * The professional edits the record and writes private notes from here.
 * Drafts live in this page, apart from the data read: a refresh, a failed
 * write or a closed sheet never erase them. After every confirmed note
 * write, the history and the dossier's notes are read again (the server's
 * order and content decide). The route mounts one instance per customer.
 */
export function ClientProfile({
  canManageInvoices = false,
  clientId,
  scope,
}: {
  canManageInvoices?: boolean;
  clientId: string;
  /** The signed-in identity, from the server session (pending loyalty writes). */
  scope: { userId: string; businessId: string };
}) {
  const { getClientProfileAction, listClientTimelineAction } =
    useClientActions();
  const [profile, setProfile] = useState<Load<ClientProfileDto>>({
    status: "loading",
  });
  const [timeline, setTimeline] = useState<TimelineState>({
    status: "loading",
    events: [],
    timezone: null,
    nextCursor: null,
    error: null,
    more: "idle",
    pages: 0,
  });
  const [profileRun, setProfileRun] = useState(0);
  const [timelineRun, setTimelineRun] = useState(0);
  const [tab, setTab] = useState<"history" | "dossier">("history");
  const backHref = useSyncExternalStore(
    noSubscription,
    () => savedDirectory(directoryKeyFor(scope)),
    () => DIRECTORY,
  );
  // One layout at a time (never the history twice in the page).
  const wide = useMediaQuery("(min-width: 1024px)");
  const alive = useRef(true);
  /**
   * Generation of profile reads, shared by every path (first load, retry,
   * "Recharger la fiche", automatic re-read, another customer): each new
   * read supersedes all older ones, whatever order the answers arrive in.
   */
  const profileRead = useRef(0);
  const timelineToken = useRef(0);
  /** History time zone for which the profile was last re-read (once each). */
  const realignedFor = useRef<string | null>(null);

  const notesList = useNotesList(clientId);
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerText, setComposerText] = useState("");
  const [editingNote, setEditingNote] = useState<ClientNoteDto | null>(null);
  const [deletingNote, setDeletingNote] = useState<ClientNoteDto | null>(null);
  const [editingClient, setEditingClient] = useState(false);
  const [clientDraft, setClientDraft] = useState(false);
  const [saved, setSaved] = useState<UpdateClientResultDto | null>(null);
  const [announcement, setAnnouncement] = useState("");
  /** Bumped when the focused control disappeared (a deleted note). */
  const [refocus, setRefocus] = useState(0);

  // After the dialog closed (its cleanup runs first, in the same commit).
  useEffect(() => {
    if (refocus === 0) return;
    const target =
      document.querySelector<HTMLElement>("[data-notes-heading]") ??
      document.getElementById("client-history");
    target?.focus();
  }, [refocus]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    const read = (profileRead.current += 1);
    void callAction(() => getClientProfileAction({ clientId })).then(
      (result) => {
        if (!alive.current || read !== profileRead.current) return;
        setProfile(
          result.ok
            ? { status: "ready", data: result.data }
            : { status: "error", error: result.error },
        );
      },
    );
    // Another customer, a newer read or leaving: this answer is obsolete.
    return () => {
      profileRead.current += 1;
    };
  }, [clientId, profileRun, getClientProfileAction]);

  useEffect(() => {
    const token = (timelineToken.current += 1);
    void callAction(() =>
      listClientTimelineAction({ clientId, limit: TIMELINE_PAGE }),
    ).then((result) => {
      if (!alive.current || token !== timelineToken.current) return;
      setTimeline((value) =>
        result.ok
          ? {
              status: "ready",
              events: result.data.events,
              timezone: result.data.timezone,
              nextCursor: result.data.nextCursor,
              error: null,
              more: "idle",
              pages: 1,
            }
          : // What was shown stays (in its own time zone), marked out of date.
            { ...value, status: "error", error: result.error, more: "idle" },
      );
    });
  }, [clientId, timelineRun, listClientTimelineAction]);

  // The business changed time zone between the two reads: re-read the
  // profile once for that zone, so both speak the same hours. Bounded: a
  // further mismatch is shown as such, never chased.
  const profileZone = profile.status === "ready" ? profile.data.timezone : null;
  useEffect(() => {
    const zone = timeline.timezone;
    if (!profileZone || !zone || profileZone === zone) return;
    if (realignedFor.current === zone) return;
    realignedFor.current = zone;
    // Same generation as every other profile read. No cleanup here: a
    // change of these inputs must not cancel a newer read in flight.
    const read = (profileRead.current += 1);
    void callAction(() => getClientProfileAction({ clientId })).then(
      (result) => {
        if (!alive.current || read !== profileRead.current) return;
        // A failed re-read keeps the profile shown; the notice stays.
        if (result.ok) setProfile({ status: "ready", data: result.data });
      },
    );
  }, [clientId, profileZone, timeline.timezone, getClientProfileAction]);

  /** A fresh history from the first page; what is shown stays meanwhile. */
  function reloadTimeline() {
    setTimeline((value) => ({
      ...value,
      status: "loading",
      error: null,
      more: "idle",
    }));
    setTimelineRun((value) => value + 1);
  }

  /** A confirmed note write: shown at once, then both views re-read. */
  function notesChanged(change: NoteChange) {
    if (change.type === "updated") {
      // Same id, same position (its date never changes).
      setTimeline((value) => ({
        ...value,
        events: value.events.map((event) =>
          event.kind === "note" && event.note.id === change.note.id
            ? { ...event, note: change.note }
            : event,
        ),
      }));
    } else if (change.type === "deleted") {
      setTimeline((value) => ({
        ...value,
        events: value.events.filter(
          (event) =>
            !(event.kind === "note" && event.note.id === change.noteId),
        ),
      }));
      // Its buttons are gone: the keyboard continues on the notes.
      setRefocus((value) => value + 1);
    }
    notesList.apply(change);
    reloadTimeline();
    notesList.reload();
    setAnnouncement(
      change.type === "created"
        ? "Note ajoutée à l’historique."
        : change.type === "updated"
          ? "Note modifiée."
          : change.type === "deleted"
            ? "Note supprimée."
            : "",
    );
  }

  /** The record as it was just written, shown at once, then read again. */
  function recordWritten(client: ClientRecordDto) {
    setProfile((value) =>
      value.status === "ready"
        ? {
            ...value,
            data: {
              ...value.data,
              client: {
                ...value.data.client,
                displayName: client.displayName,
                firstName: client.firstName,
                lastName: client.lastName,
                email: client.email,
                phone: client.phone,
              },
            },
          }
        : value,
    );
    // A newer read supersedes any older one still in flight.
    setProfileRun((value) => value + 1);
  }

  function clientSaved(result: UpdateClientResultDto) {
    setSaved(result);
    recordWritten(result.client);
    setAnnouncement(
      result.changed ? "Fiche mise à jour." : "Aucune modification.",
    );
  }

  function showHistory() {
    if (!wide) setTab("history");
    window.setTimeout(() => {
      const heading = document.getElementById("client-history");
      heading?.scrollIntoView?.({ block: "start" });
      heading?.focus();
    }, 0);
  }

  async function loadOlder() {
    if (timeline.status !== "ready" || !timeline.nextCursor) return;
    if (timeline.more === "loading") return;
    const token = timelineToken.current;
    const cursor = timeline.nextCursor;
    setTimeline((value) => ({ ...value, more: "loading" }));
    const result = await callAction(() =>
      listClientTimelineAction({ clientId, limit: TIMELINE_PAGE, cursor }),
    );
    if (!alive.current || token !== timelineToken.current) return;
    if (!result.ok) {
      if (isCursorError(result.error)) {
        // The cursor no longer fits: a fresh history from the top.
        reloadTimeline();
        return;
      }
      setTimeline((value) => ({ ...value, more: result.error }));
      return;
    }
    if (result.data.timezone !== timeline.timezone) {
      // Hours of another time zone: never mixed with what is shown. The
      // sequence starts again from the first page (on this request only).
      reloadTimeline();
      return;
    }
    // Existing events are never replaced; a page can only add to them.
    setTimeline((value) => ({
      ...value,
      events: appendUnique(value.events, result.data.events),
      nextCursor: result.data.nextCursor,
      more: "idle",
      pages: value.pages + 1,
    }));
  }

  if (profile.status === "error") {
    if (profile.error.code === "client_not_found") {
      return (
        <Page backHref={backHref}>
          <div className="flex flex-col items-start gap-3 rounded-3xl border border-line bg-paper-raised px-5 py-7">
            <h1 className="font-display text-[28px] leading-tight text-ink">
              Cette fiche n’existe pas ou plus
            </h1>
            <p className="text-[14.5px] text-ink-soft">
              Elle a pu être fusionnée avec une autre fiche, ou le lien est
              incorrect.
            </p>
            <Link
              href={backHref as "/app/clients"}
              className="text-[14.5px] font-semibold text-ink underline decoration-line-strong underline-offset-4"
            >
              Retour aux fiches
            </Link>
          </div>
        </Page>
      );
    }
    return (
      <Page backHref={backHref}>
        <CrmError
          error={profile.error}
          onRetry={() => {
            setProfile({ status: "loading" });
            setProfileRun((value) => value + 1);
          }}
        >
          {profile.error.code === "unauthenticated"
            ? undefined
            : "La fiche n’a pas pu être chargée."}
        </CrmError>
      </Page>
    );
  }

  if (profile.status === "loading") {
    return (
      <Page backHref={backHref}>
        <ProfileSkeleton />
      </Page>
    );
  }

  const data = profile.data;
  const noteHandlers: NoteHandlers = {
    onAdd: () => setComposerOpen(true),
    onEdit: setEditingNote,
    onDelete: setDeletingNote,
  };
  const history = (
    <Timeline
      state={timeline}
      client={data.client}
      notes={noteHandlers}
      onLoadOlder={() => void loadOlder()}
      onRetry={reloadTimeline}
    />
  );
  const loyalty = (
    <ClientLoyalty
      // One card per signed-in user, business and customer: nothing open,
      // typed or read under one identity is kept for another.
      key={`loyalty:${scope.userId}:${scope.businessId}:${clientId}`}
      timezone={data.timezone}
      visits={loyaltyVisits(data, timeline.events)}
      scope={{ ...scope, clientId }}
      onChanged={reloadTimeline}
    />
  );
  const clientHub = (
    <ClientHubAccess
      // One card per signed-in user, business and customer, like loyalty.
      key={`hub:${scope.userId}:${scope.businessId}:${clientId}`}
      clientId={clientId}
      email={data.client.email}
      displayName={data.client.displayName}
      timezone={data.timezone}
      onEditClient={() => setEditingClient(true)}
      onStale={() => setProfileRun((value) => value + 1)}
    />
  );
  const privacy = (
    <ClientDataExport
      key={`privacy:${scope.userId}:${scope.businessId}:${clientId}`}
      clientId={clientId}
      displayName={data.client.displayName}
      onErased={() => {
        setProfileRun((value) => value + 1);
        reloadTimeline();
      }}
    />
  );
  const dossier = (
    <Dossier
      profile={data}
      loyalty={loyalty}
      clientHub={clientHub}
      privacy={privacy}
      notes={notesList.state}
      noteHandlers={noteHandlers}
      onNotesRetry={notesList.reload}
      onShowHistory={showHistory}
      invoices={
        canManageInvoices && (
          <Link
            href={{
              pathname: "/app/clients/factures",
              query: { client: clientId },
            }}
            className="inline-flex min-h-11 items-center self-start text-sm font-medium text-ink underline underline-offset-4"
          >
            Coordonnées de facturation et PDF
          </Link>
        )
      }
      onEditClient={() => setEditingClient(true)}
      clientDraft={clientDraft}
      saved={saved}
    />
  );

  return (
    <Page backHref={backHref}>
      <RelationshipHeader
        profile={data}
        onEditClient={() => setEditingClient(true)}
      />
      <PhoneSuggestion
        key={`phone:${scope.userId}:${scope.businessId}:${clientId}`}
        clientId={clientId}
        phone={data.client.phone}
        timezone={data.timezone}
        onAccepted={recordWritten}
      />
      <NextAppointment profile={data} />
      <Visits profile={data} />
      {timeline.timezone && timeline.timezone !== data.timezone ? (
        <Notice
          tone="info"
          action={
            <button
              type="button"
              onClick={() => {
                realignedFor.current = null;
                setProfileRun((value) => value + 1);
                reloadTimeline();
              }}
              className="cursor-pointer text-[14px] font-semibold text-ink underline decoration-line-strong underline-offset-4"
            >
              Recharger la fiche
            </button>
          }
        >
          Le fuseau horaire du commerce a changé : la fiche est en heures de{" "}
          {data.timezone}, l’historique en heures de {timeline.timezone}.
        </Notice>
      ) : null}

      {wide ? (
        // Desktop: the history at the centre, the dossier alongside.
        <div className="grid grid-cols-[minmax(0,1.7fr)_minmax(18rem,1fr)] items-start gap-6">
          {history}
          <div className="flex min-w-0 flex-col gap-4">{dossier}</div>
        </div>
      ) : (
        // Phones and tablets: the history first, the dossier one tap away.
        <div className="flex flex-col gap-4">
          <Tabs value={tab} onChange={setTab} />
          <div
            role="tabpanel"
            key={tab}
            id={`client-tab-${tab}`}
            className={slideClass(tab === "history")}
            aria-labelledby={`client-tab-${tab}-label`}
          >
            {tab === "history" ? history : dossier}
          </div>
        </div>
      )}

      <p className="sr-only" role="status">
        {announcement}
      </p>
      <NoteComposerSheet
        clientId={clientId}
        open={composerOpen}
        text={composerText}
        onTextChange={setComposerText}
        onClose={() => setComposerOpen(false)}
        onChanged={notesChanged}
      />
      <NoteEditorSheet
        clientId={clientId}
        note={editingNote}
        onClose={() => setEditingNote(null)}
        onChanged={notesChanged}
        onSaveAsNew={(text) => {
          setEditingNote(null);
          setComposerText(text);
          setComposerOpen(true);
        }}
      />
      <DeleteNoteDialog
        clientId={clientId}
        note={deletingNote}
        onClose={() => setDeletingNote(null)}
        onChanged={notesChanged}
      />
      <EditClientSheet
        clientId={clientId}
        open={editingClient}
        onClose={() => setEditingClient(false)}
        onSaved={clientSaved}
        onDraftChange={setClientDraft}
      />
    </Page>
  );
}

// ---------------------------------------------------------------------------

function Page({
  backHref,
  children,
}: {
  backHref: string;
  children: ReactNode;
}) {
  const { Clients } = useClientWords();
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 pt-3 pb-16 sm:px-6 lg:px-8 lg:pt-8">
        <Link
          href={backHref as "/app/clients"}
          className="-ml-1 flex w-fit items-center gap-1 rounded-lg px-1 py-1 text-[14px] text-ink-soft hover:text-ink"
        >
          <ChevronLeftIcon size={16} /> {Clients}
        </Link>
        {children}
      </div>
    </div>
  );
}

function RelationshipHeader({
  profile,
  onEditClient,
}: {
  profile: ClientProfileDto;
  onEditClient: () => void;
}) {
  const { client, overview } = profile;
  const since = overview.firstCompletedVisitAt
    ? `Première visite en ${monthAndYear(overview.firstCompletedVisitAt)}`
    : `Fiche créée le ${dayMonthYear(client.createdAt)}`;
  return (
    <header className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        <ClientNameTransition id={client.id} detail>
          <h1 className="font-display text-[46px] leading-[0.95] wrap-anywhere text-ink sm:text-[60px]">
            {client.displayName}
          </h1>
        </ClientNameTransition>
        <p className="mt-2 text-[14.5px] text-ink-muted">{since}</p>
      </div>
      <Reach client={client} onEditClient={onEditClient} />
    </header>
  );
}

/** One tap to reach her; what is missing is one tap from being added. */
function Reach({
  client,
  onEditClient,
}: {
  client: ClientProfileDto["client"];
  onEditClient: () => void;
}) {
  const shape =
    "flex h-13 cursor-pointer items-center justify-center gap-2 rounded-2xl px-3 text-[15px] font-semibold [&>svg]:shrink-0";
  const plain = cn(
    shape,
    "border border-line bg-paper-raised text-ink hover:border-line-strong",
  );
  const tel = client.phone?.replace(/[^+\d]/g, "");
  return (
    <div className="grid shrink-0 auto-cols-fr grid-flow-col gap-2">
      {tel ? (
        <>
          <a
            href={`tel:${tel}`}
            aria-label={`Appeler ${client.displayName}`}
            className={cn(shape, "bg-ink text-paper")}
          >
            <PhoneIcon size={18} /> Appeler
          </a>
          <a
            href={`sms:${tel}`}
            aria-label={`Message à ${client.displayName}`}
            className={plain}
          >
            <MessageIcon size={18} /> Message
          </a>
        </>
      ) : (
        <button type="button" onClick={onEditClient} className={plain}>
          <PlusIcon size={18} /> Téléphone
          <span className="sr-only">: l’ajouter à la fiche</span>
        </button>
      )}
      {client.email ? (
        <a
          href={`mailto:${client.email}`}
          aria-label={`Email à ${client.displayName}`}
          className={plain}
        >
          <MailIcon size={18} /> Email
        </a>
      ) : (
        <button type="button" onClick={onEditClient} className={plain}>
          <PlusIcon size={18} /> Email
          <span className="sr-only">: l’ajouter à la fiche</span>
        </button>
      )}
    </div>
  );
}

/** How many visits, how often, and where she is between two of them. */
function Visits({ profile }: { profile: ClientProfileDto }) {
  const { overview } = profile;
  const rhythm = rhythmOf(profile);
  const favorite = overview.favoriteService;
  const last = overview.lastCompletedVisitAt;
  const ago = rhythm.since === null ? null : agoLabel(rhythm.since);
  return (
    <section
      aria-label="Ses visites"
      className="grid gap-x-10 gap-y-5 rounded-3xl border border-line bg-paper-raised px-5 py-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:items-center"
    >
      <div className="flex items-center gap-5">
        <p className="flex shrink-0 flex-col items-center">
          <span className="font-display text-[58px] leading-[0.85] text-ink tabular-nums">
            {overview.completedCount}
          </span>
          <span className="mt-1.5 text-[13px] text-ink-muted">
            visite{overview.completedCount > 1 ? "s" : ""}
          </span>
        </p>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-[17px] leading-snug font-semibold text-ink">
            {rhythm.every
              ? everyLabel(rhythm.every)
              : ago
                ? `Dernière visite ${ago}`
                : "Pas encore de visite"}
          </p>
          {rhythm.every && ago ? (
            <p className="text-[14px] text-ink-soft">
              Dernière visite {ago}
              {rhythm.late ? ", plus que d’habitude" : null}
            </p>
          ) : null}
          {favorite ? (
            <p className="text-[14px] wrap-anywhere text-ink-soft">
              Le plus souvent : {favorite.currentName ?? "Prestation supprimée"}
              {favorite.active === false ? " (plus proposée)" : null}
            </p>
          ) : null}
        </div>
      </div>
      {last && rhythm.every ? (
        <VisitRail
          rhythm={{ ...rhythm, every: rhythm.every }}
          last={shortDate(last)}
          next={
            profile.nextAppointment
              ? shortDate(profile.nextAppointment.startsAt)
              : null
          }
        />
      ) : null}
    </section>
  );
}

/**
 * From her last visit to the next one, or to the day her average leads to:
 * how far along she is today. Drawn only (the sentences beside say it).
 */
function VisitRail({
  rhythm,
  last,
  next,
}: {
  rhythm: Rhythm & { every: number };
  last: string;
  next: string | null;
}) {
  const since = rhythm.since ?? 0;
  const goal = next === null ? rhythm.every : since + (rhythm.until ?? 0);
  const length = Math.max(goal, since, 1);
  // A label keeps inside the rail: centred midway, flush at both ends.
  const place = (days: number) => {
    const share = `${(days / length) * 100}%`;
    return { left: share, translate: `-${share}` };
  };
  return (
    <div
      aria-hidden="true"
      className="relative h-14 text-[12.5px] whitespace-nowrap text-ink-muted"
    >
      <span
        className="absolute top-0 font-semibold text-accent-strong"
        style={place(since)}
      >
        aujourd’hui
      </span>
      <span className="absolute inset-x-0 top-[26px] h-[3px] rounded-full bg-line-strong/50" />
      <span
        className="absolute top-[26px] left-0 h-[3px] origin-left rounded-full bg-accent motion-safe:animate-[visit-rail_700ms_cubic-bezier(0.2,0.8,0.2,1)_both]"
        style={{ width: `${(since / length) * 100}%` }}
      />
      <span className="absolute top-[22px] left-0 size-[11px] rounded-full bg-accent" />
      <span
        className="absolute top-[22px] size-[11px] rounded-full border-2 border-accent bg-paper-raised"
        style={place(goal)}
      />
      <span className="absolute bottom-0 left-0">{last}</span>
      <span className="absolute bottom-0" style={place(goal)}>
        {next ?? `d’habitude ${formatDayMonth(rhythm.usual!)}`}
      </span>
    </div>
  );
}

function NextAppointment({ profile }: { profile: ClientProfileDto }) {
  const next = profile.nextAppointment;
  const pending = profile.overview.pastConfirmedCount;
  const until = rhythmOf(profile).until;
  return (
    <>
      {next && until !== null ? (
        <section
          aria-label="Prochain rendez-vous"
          className="relative flex items-center gap-4 rounded-3xl border border-accent/20 bg-accent-soft px-5 py-5"
        >
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-semibold text-accent-strong">
              Prochain rendez-vous {aheadLabel(until)}
            </p>
            <p className="mt-1.5 font-display text-[34px] leading-none text-ink tabular-nums">
              {dayAndTime(next.startsAt)}
            </p>
            <p className="mt-2 text-[14.5px] wrap-anywhere text-ink-soft">
              {next.service.name} · jusqu’à {timeLabel(next.endsAt)} ·{" "}
              {formatPrice(next.price.amountCents, next.price.currency)} prévus
            </p>
            {profile.overview.upcomingCount > 1 ? (
              <p className="mt-0.5 text-[13px] text-ink-muted">
                et {profile.overview.upcomingCount - 1} autre
                {profile.overview.upcomingCount > 2 ? "s" : ""} à venir
              </p>
            ) : null}
          </div>
          {/* The whole card opens the day. */}
          <Link
            href={agendaDayHref(next.startsAt)}
            aria-label="Voir la journée dans l’agenda"
            className="shrink-0 text-ink-soft after:absolute after:inset-0 after:rounded-3xl"
          >
            <ChevronRightIcon size={22} />
          </Link>
        </section>
      ) : null}
      {pending > 0 ? (
        <Notice
          tone="warning"
          action={
            <Link
              href="/app"
              className="text-[14px] font-semibold text-ink underline decoration-line-strong underline-offset-4"
            >
              Indiquer dans l’agenda
            </Link>
          }
        >
          {pending === 1
            ? "Un rendez-vous passé attend son statut."
            : `${pending} rendez-vous passés attendent leur statut.`}
        </Notice>
      ) : null}
    </>
  );
}

function Tabs({
  value,
  onChange,
}: {
  value: "history" | "dossier";
  onChange: (value: "history" | "dossier") => void;
}) {
  const options = [
    { value: "history", label: "Historique" },
    { value: "dossier", label: "Dossier" },
  ] as const;
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div
      role="tablist"
      aria-label="Fiche"
      className="sticky top-0 z-10 grid grid-cols-2 rounded-2xl bg-sand p-1"
    >
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(element) => {
              refs.current[index] = element;
            }}
            type="button"
            role="tab"
            id={`client-tab-${option.value}-label`}
            aria-selected={selected}
            aria-controls={`client-tab-${option.value}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => {
              if (event.key !== "ArrowRight" && event.key !== "ArrowLeft")
                return;
              event.preventDefault();
              const next = options[(index + 1) % options.length]!;
              onChange(next.value);
              refs.current[(index + 1) % options.length]?.focus();
            }}
            className={cn(
              "h-10 cursor-pointer rounded-xl text-[14.5px] transition-colors",
              selected
                ? "bg-paper-raised font-semibold text-ink shadow-[0_1px_3px_rgb(var(--shadow-rgb)/0.12)]"
                : "text-ink-soft hover:text-ink",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Dossier: what is durably known, only from the CRM read model.
// ---------------------------------------------------------------------------

function Dossier({
  profile,
  loyalty,
  clientHub,
  privacy,
  notes,
  noteHandlers,
  onNotesRetry,
  onShowHistory,
  invoices,
  onEditClient,
  clientDraft,
  saved,
}: {
  profile: ClientProfileDto;
  /** The customer's loyalty (its own reads and writes). */
  loyalty: ReactNode;
  /** Her Client Hub access (its own reads and writes). */
  clientHub: ReactNode;
  /** Her personal data, exported on her request (point 205). */
  privacy: ReactNode;
  notes: NotesListState;
  noteHandlers: NoteHandlers;
  onNotesRetry: () => void;
  onShowHistory: () => void;
  /** Her billing details, for whoever may write invoices. */
  invoices: ReactNode;
  onEditClient: () => void;
  /** Unsaved changes are kept in the edit form. */
  clientDraft: boolean;
  /** The last confirmed save, for its message. */
  saved: UpdateClientResultDto | null;
}) {
  const { client, overview, upcoming } = profile;
  const others = overview.upcomingCount - upcoming.length;
  const observed = [
    overview.firstCompletedVisitAt
      ? ["Première visite", longDate(overview.firstCompletedVisitAt)]
      : null,
    overview.lastCompletedVisitAt
      ? ["Dernière visite", longDate(overview.lastCompletedVisitAt)]
      : null,
    overview.favoriteService
      ? [
          "Prestation favorite",
          `${overview.favoriteService.currentName ?? "Prestation supprimée"} · ${overview.favoriteService.completedCount} fois${overview.favoriteService.active === false ? " · plus proposée" : ""}`,
        ]
      : null,
    overview.cancelledCount > 0
      ? ["Annulations", String(overview.cancelledCount)]
      : null,
    overview.noShowCount > 0
      ? ["Absences", String(overview.noShowCount)]
      : null,
  ].filter((entry): entry is [string, string] => entry !== null);

  return (
    <div className="flex flex-col gap-4">
      <DossierSection
        title="Coordonnées"
        action={
          <button
            type="button"
            onClick={onEditClient}
            aria-label={
              clientDraft
                ? "Reprendre la modification de la fiche"
                : "Modifier la fiche"
            }
            className="flex h-10 shrink-0 cursor-pointer items-center rounded-xl border border-line px-3 text-[13.5px] font-medium text-ink hover:border-line-strong"
          >
            {clientDraft ? "Reprendre la modification" : "Modifier"}
          </button>
        }
      >
        {clientDraft ? (
          <p className="text-[13px] text-ink-muted">
            Modifications non enregistrées, conservées pour plus tard.
          </p>
        ) : null}
        {saved ? <SavedMessage result={saved} /> : null}
        <ContactLine
          icon={<MailIcon size={17} />}
          label="Email"
          value={client.email}
        />
        <ContactLine
          icon={<PhoneIcon size={17} />}
          label="Téléphone"
          value={client.phone}
        />
        <p className="text-[13px] text-ink-muted">
          Fiche créée le {dayMonthYear(client.createdAt)}
        </p>
        {invoices}
      </DossierSection>

      <DossierNotes
        list={notes}
        profileTimezone={profile.timezone}
        onAdd={noteHandlers.onAdd}
        onEdit={noteHandlers.onEdit}
        onDelete={noteHandlers.onDelete}
        onRetry={onNotesRetry}
        onShowHistory={onShowHistory}
      />

      {loyalty}

      {/* A single one is already pinned at the top. */}
      {upcoming.length > 1 ? (
        <DossierSection title="À venir">
          <ul className="flex flex-col gap-2.5">
            {upcoming.map((appointment) => (
              <li
                key={appointment.id}
                className="flex min-w-0 flex-col gap-0.5"
              >
                <span className="text-[14.5px] font-medium text-ink">
                  {dayAndTime(appointment.startsAt)}
                </span>
                <span className="text-[13.5px] wrap-anywhere text-ink-soft">
                  {appointment.service.name}
                </span>
                <Link
                  href={agendaDayHref(appointment.startsAt)}
                  className="w-fit text-[13px] text-ink-soft underline decoration-line-strong underline-offset-4 hover:text-ink"
                >
                  Voir la journée dans l’agenda
                </Link>
              </li>
            ))}
            {others > 0 ? (
              <li className="text-[13.5px] text-ink-muted">
                et {others} autre{others > 1 ? "s" : ""} plus tard
              </li>
            ) : null}
          </ul>
        </DossierSection>
      ) : null}

      <DossierSection title="Habitudes observées">
        {observed.length === 0 ? (
          <p className="text-[14px] text-ink-muted">
            Rien à observer pour l’instant : aucune visite terminée.
          </p>
        ) : (
          <dl className="grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)] gap-x-3 gap-y-2 text-[14px]">
            {observed.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-ink-muted">{label}</dt>
                <dd className="min-w-0 wrap-anywhere text-ink">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </DossierSection>

      {overview.completedServiceValue.length > 0 ? (
        <DossierSection title="Valeur des prestations réalisées">
          <ul className="flex flex-col gap-2">
            {overview.completedServiceValue.map((value) => (
              <li key={value.currency} className="flex flex-col">
                <span className="font-display text-[26px] leading-tight wrap-anywhere text-ink tabular-nums">
                  {formatPrice(value.amountCents, value.currency)}
                </span>
                <span className="text-[13px] text-ink-muted">
                  {value.appointmentCount} rendez-vous terminé
                  {value.appointmentCount > 1 ? "s" : ""}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-[13px] text-ink-muted">
            Somme des prix enregistrés sur les rendez-vous terminés. Ce n’est
            pas un encaissement.
          </p>
        </DossierSection>
      ) : null}

      {clientHub}

      {privacy}

      <p className="px-1 text-[12.5px] text-ink-muted">
        Heures affichées dans le fuseau {profile.timezone}.
      </p>
    </div>
  );
}

/**
 * Visits a reward can be attached to when it is used: her upcoming and
 * shown past appointments that took or will take place (not cancelled or
 * missed), newest first, as already read for this file.
 */
function loyaltyVisits(
  profile: ClientProfileDto,
  events: ClientTimelineEvent[],
): LoyaltyVisit[] {
  const seen = new Set<string>();
  const visits: LoyaltyVisit[] = [];
  const add = (appointment: AppointmentSummaryDto) => {
    if (seen.has(appointment.id)) return;
    if (
      appointment.status !== "completed" &&
      appointment.status !== "confirmed"
    )
      return;
    seen.add(appointment.id);
    visits.push({
      id: appointment.id,
      label: `${dayAndTime(appointment.startsAt)} · ${appointment.service.name}`,
    });
  };
  [...profile.upcoming].reverse().forEach(add);
  for (const event of events)
    if (event.kind === "appointment") add(event.appointment);
  return visits;
}

function DossierSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-3 rounded-3xl border border-line bg-paper-raised px-5 py-5"
    >
      {/* Wraps when the action is long (a kept draft) on narrow phones. */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id={id} className="font-display text-[22px] leading-tight text-ink">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** What a confirmed save changed, and what keeps its former contact. */
function SavedMessage({ result }: { result: UpdateClientResultDto }) {
  const {
    upcomingAppointmentsWithOtherEmail: upcoming,
    queuedEmailsToOtherAddress: queued,
  } = result.retained;
  const kept = [
    upcoming > 0
      ? `${upcoming} rendez-vous à venir ${upcoming > 1 ? "gardent" : "garde"} l’email indiqué à la réservation`
      : null,
    queued > 0
      ? `${queued} email${queued > 1 ? "s" : ""} déjà programmé${queued > 1 ? "s" : ""} ${queued > 1 ? "restent adressés" : "reste adressé"} à l’ancienne adresse`
      : null,
  ].filter(Boolean);
  return (
    <Notice tone="success">
      {result.changed
        ? "Fiche mise à jour."
        : "Aucune modification : la fiche avait déjà ces informations."}
      {kept.length > 0 ? ` ${kept.join(" ; ")}.` : null}
    </Notice>
  );
}

function ContactLine({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: string | null;
}) {
  const [copied, setCopied] = useState(false);
  const valueRef = useRef<HTMLSpanElement>(null);

  async function copy() {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard refused: select the text so it can be copied by hand.
      const range = document.createRange();
      if (valueRef.current) range.selectNodeContents(valueRef.current);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
  }

  return (
    <div className="flex items-center gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-sand text-ink-soft">
        {icon}
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-[12px] text-ink-muted">{label}</span>
        {value ? (
          <span
            ref={valueRef}
            className="text-[14.5px] break-all text-ink select-all"
          >
            {value}
          </span>
        ) : (
          <span className="text-[14.5px] text-ink-muted">Non renseigné</span>
        )}
      </div>
      {value ? (
        <button
          type="button"
          onClick={() => void copy()}
          aria-label={`Copier ${label === "Email" ? "l’email" : "le téléphone"}`}
          className="flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-[13.5px] text-ink-soft hover:bg-sand hover:text-ink"
        >
          <CopyIcon size={16} />
          <span aria-live="polite">{copied ? "Copié" : "Copier"}</span>
        </button>
      ) : null}
    </div>
  );
}

function ProfileSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true">
      <span className="sr-only" role="status">
        Chargement de la fiche…
      </span>
      <div className="flex items-center gap-4">
        <span className="size-14 animate-pulse rounded-full bg-sand" />
        <span className="flex flex-col gap-2">
          <span className="h-8 w-56 animate-pulse rounded-xl bg-sand" />
          <span className="h-3.5 w-40 animate-pulse rounded-full bg-sand/70" />
        </span>
      </div>
      <span className="h-20 animate-pulse rounded-3xl bg-sand/70" />
      <span className="h-64 animate-pulse rounded-3xl bg-sand/50" />
    </div>
  );
}
